import { ProjectAuthorizationService } from "./authorization/project-authorization.js";
import { createRuntimeConfig, type RuntimeConfig } from "./config/config.js";
import { DatabaseError, RelayDatabase } from "./database/database.js";
import { AuditLog } from "./events/audit-log.js";
import { RuntimeEventBus } from "./events/event-bus.js";
import { OrchestrationError, TaskOrchestrationEngine } from "./orchestration/task-engine.js";
import { CommandExecutionPolicy, type CommandTemplate } from "./policy/command-policy.js";
import { RecoveryService, type RecoveryReport } from "./recovery/recovery-service.js";
import {
  ProcessSupervisor,
  SupervisorError,
  type ProcessTreeTerminator,
} from "./supervisor/process-supervisor.js";
import { RoutingService } from "./routing/routing-service.js";

export type RuntimeLifecycleState =
  | "INITIALIZE"
  | "DATABASE_READY"
  | "MIGRATIONS_VERIFIED"
  | "POLICY_READY"
  | "AUTHORIZATION_READY"
  | "RECOVERY_EXECUTED"
  | "RUNTIME_READY"
  | "FAILED"
  | "CLOSED";

export interface LocalRuntimeOptions {
  config?: Partial<RuntimeConfig>;
  commandTemplates?: readonly CommandTemplate[];
  autoMigrate?: boolean;
  /** Runs crash/restart recovery automatically during startup (default: true). */
  autoRecover?: boolean;
  /** Optional custom process-tree termination strategy (for platform integration or tests). */
  processTreeTerminator?: ProcessTreeTerminator;
}

export interface LocalRuntime {
  readonly config: RuntimeConfig;
  readonly database: RelayDatabase;
  readonly auditLog: AuditLog;
  readonly events: RuntimeEventBus;
  readonly authorization: ProjectAuthorizationService;
  readonly policy: CommandExecutionPolicy;
  readonly supervisor: ProcessSupervisor;
  readonly engine: TaskOrchestrationEngine;
  readonly recovery: RecoveryService;
  readonly routing: RoutingService;
  getLifecycleState(): RuntimeLifecycleState;
  getLifecycleHistory(): readonly RuntimeLifecycleState[];
  getLastRecoveryReport(): RecoveryReport | null;
  completeRecovery(): RecoveryReport;
  close(): void;
}

/**
 * Composes the headless Local Runtime Core with no Electron, React, HTTP, or MCP dependencies.
 * Startup runs deterministic lifecycle phases and fails closed if integrity checks or recovery fail.
 */
export function createLocalRuntime(options: LocalRuntimeOptions = {}): LocalRuntime {
  const history: RuntimeLifecycleState[] = ["INITIALIZE"];
  let state: RuntimeLifecycleState = "INITIALIZE";
  let lastRecoveryReport: RecoveryReport | null = null;
  let database: RelayDatabase | null = null;

  const setState = (next: RuntimeLifecycleState): void => {
    state = next;
    history.push(next);
  };

  try {
    const config = createRuntimeConfig(options.config);
    database = new RelayDatabase(config.databasePath);
    setState("DATABASE_READY");

    if (options.autoMigrate !== false) {
      database.migrate();
      const integrity = database.integrityCheck();
      if (!integrity.ok) {
        throw new DatabaseError(
          `SQLite integrity check failed during startup: ${integrity.messages.join("; ")}`,
        );
      }
      const fkViolations = database.foreignKeyCheck();
      if (fkViolations.length > 0) {
        throw new DatabaseError(
          `SQLite foreign key check failed during startup (${fkViolations.length} violation(s))`,
        );
      }
      setState("MIGRATIONS_VERIFIED");
    }

    const auditLog = new AuditLog(database);
    const events = new RuntimeEventBus(database);
    const authorization = new ProjectAuthorizationService(database, auditLog, config);
    const policy = new CommandExecutionPolicy(
      authorization,
      auditLog,
      config,
      options.commandTemplates ?? [],
    );
    setState("POLICY_READY");
    setState("AUTHORIZATION_READY");

    const supervisor = new ProcessSupervisor(
      database,
      policy,
      events,
      auditLog,
      config,
      options.processTreeTerminator,
    );
    const engine = new TaskOrchestrationEngine(database, authorization, events, auditLog, config);
    const recovery = new RecoveryService(database, engine, events, auditLog);
    const routing = new RoutingService(database, authorization, auditLog);

    engine.setReadinessGuard(() => {
      if (state !== "RUNTIME_READY") {
        throw new OrchestrationError(
          "runtime_not_ready",
          `Task operation blocked while runtime state is '${state}' (requires 'RUNTIME_READY')`,
        );
      }
    });

    supervisor.setReadinessGuard(() => {
      if (state !== "RUNTIME_READY") {
        throw new SupervisorError(
          "runtime_not_ready",
          `Process execution blocked while runtime state is '${state}' (requires 'RUNTIME_READY')`,
        );
      }
    });

    const autoRecover = options.autoRecover !== false;
    if (autoRecover && options.autoMigrate !== false) {
      lastRecoveryReport = recovery.recover();
      setState("RECOVERY_EXECUTED");
      setState("RUNTIME_READY");
    } else if (options.autoMigrate === false) {
      // Explicit opt-out of migrations/recovery (used by low-level DB migration tests).
      setState("RUNTIME_READY");
    }

    const dbRef = database;

    return {
      config,
      database: dbRef,
      auditLog,
      events,
      authorization,
      policy,
      supervisor,
      engine,
      recovery,
      routing,
      getLifecycleState(): RuntimeLifecycleState {
        return state;
      },
      getLifecycleHistory(): readonly RuntimeLifecycleState[] {
        return [...history];
      },
      getLastRecoveryReport(): RecoveryReport | null {
        return lastRecoveryReport;
      },
      completeRecovery(): RecoveryReport {
        if (state === "RUNTIME_READY" && lastRecoveryReport) {
          return { ...lastRecoveryReport, alreadyExecuted: true };
        }
        if (state === "FAILED" || state === "CLOSED") {
          throw new Error(`Cannot execute recovery while runtime state is '${state}'`);
        }
        lastRecoveryReport = recovery.recover();
        setState("RECOVERY_EXECUTED");
        setState("RUNTIME_READY");
        return lastRecoveryReport;
      },
      close(): void {
        if (state !== "CLOSED") {
          setState("CLOSED");
        }
        dbRef.close();
      },
    };
  } catch (err) {
    setState("FAILED");
    if (database && !database.isClosed()) {
      try {
        database.close();
      } catch {
        // Ignore close error while preserving original startup error.
      }
    }
    throw err;
  }
}
