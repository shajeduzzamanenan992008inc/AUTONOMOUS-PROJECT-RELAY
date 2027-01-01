export interface Migration {
  version: number;
  name: string;
  sql: string;
}

export const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    name: "initial_schema",
    sql: `
      CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY,
        realpath TEXT NOT NULL UNIQUE,
        display_name TEXT NOT NULL,
        authorized_at TEXT NOT NULL,
        consent_hash TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('active', 'suspended', 'revoked')),
        last_accessed_at TEXT
      );

      CREATE TABLE IF NOT EXISTS project_authorizations (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        consent_hash TEXT NOT NULL,
        allowed_ops_json TEXT NOT NULL,
        arg_allowlist_json TEXT,
        granted_by TEXT NOT NULL,
        granted_at TEXT NOT NULL,
        revoked_at TEXT,
        revoked_by TEXT,
        status TEXT NOT NULL CHECK (status IN ('active', 'revoked')),
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS workflows (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        mode TEXT NOT NULL CHECK (mode IN ('continuous_project', 'task_completion')),
        name TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('planning', 'active', 'paused', 'completed', 'cancelled')),
        task_order_json TEXT NOT NULL,
        current_index INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE RESTRICT
      );

      CREATE TABLE IF NOT EXISTS tasks (
        id TEXT PRIMARY KEY,
        workflow_id TEXT,
        project_id TEXT NOT NULL,
        agent_id TEXT,
        mode TEXT NOT NULL CHECK (mode IN ('continuous_project', 'task_completion')),
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        working_dir TEXT NOT NULL,
        depends_on_json TEXT NOT NULL,
        acceptance_criteria_json TEXT NOT NULL,
        risk_level TEXT NOT NULL CHECK (risk_level IN ('read', 'write', 'destructive', 'push')),
        retry_policy_json TEXT NOT NULL,
        timeout_ms INTEGER,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN (
          'created', 'queued', 'blocked_waiting_deps', 'awaiting_approval',
          'dispatched', 'running', 'collecting_evidence', 'reviewing',
          'completed', 'failed', 'cancelled', 'escalated', 'rejected'
        )),
        attempt_count INTEGER NOT NULL DEFAULT 0,
        result_json TEXT,
        approved_at TEXT,
        approved_by TEXT,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE RESTRICT,
        FOREIGN KEY (workflow_id) REFERENCES workflows(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS workflow_steps (
        id TEXT PRIMARY KEY,
        workflow_id TEXT NOT NULL,
        task_id TEXT NOT NULL,
        step_index INTEGER NOT NULL,
        depends_on_task_id TEXT,
        created_at TEXT NOT NULL,
        UNIQUE (workflow_id, step_index),
        UNIQUE (workflow_id, task_id),
        FOREIGN KEY (workflow_id) REFERENCES workflows(id) ON DELETE CASCADE,
        FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
        FOREIGN KEY (depends_on_task_id) REFERENCES tasks(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS execution_events (
        id TEXT PRIMARY KEY,
        task_id TEXT,
        workflow_id TEXT,
        type TEXT NOT NULL,
        from_status TEXT,
        to_status TEXT,
        details TEXT,
        payload_json TEXT,
        timestamp TEXT NOT NULL,
        FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
        FOREIGN KEY (workflow_id) REFERENCES workflows(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS task_evidence (
        id TEXT PRIMARY KEY,
        task_id TEXT NOT NULL,
        log_id TEXT NOT NULL,
        stdout_sanitized TEXT,
        stderr_sanitized TEXT,
        diff_json TEXT,
        test_results_json TEXT,
        files_changed_json TEXT NOT NULL,
        metrics_json TEXT,
        content_hash TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS agent_execution_sessions (
        id TEXT PRIMARY KEY,
        task_id TEXT NOT NULL,
        project_id TEXT NOT NULL,
        agent_id TEXT,
        pid INTEGER,
        command_id TEXT NOT NULL,
        executable TEXT NOT NULL,
        args_json TEXT NOT NULL,
        working_dir TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN (
          'starting', 'running', 'completed', 'failed', 'timed_out', 'terminated', 'interrupted'
        )),
        exit_code INTEGER,
        signal TEXT,
        started_at TEXT NOT NULL,
        finished_at TEXT,
        duration_ms INTEGER,
        stdout_bytes INTEGER NOT NULL DEFAULT 0,
        stderr_bytes INTEGER NOT NULL DEFAULT 0,
        truncated INTEGER NOT NULL DEFAULT 0,
        error_message TEXT,
        FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE RESTRICT
      );

      CREATE TABLE IF NOT EXISTS approval_requests (
        id TEXT PRIMARY KEY,
        task_id TEXT NOT NULL,
        risk_level TEXT NOT NULL CHECK (risk_level IN ('read', 'write', 'destructive', 'push')),
        requested_by TEXT NOT NULL CHECK (requested_by IN ('user', 'mcp_client')),
        requested_at TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        approved INTEGER NOT NULL DEFAULT 0 CHECK (approved IN (0, 1)),
        approved_by TEXT,
        approved_at TEXT,
        denied_at TEXT,
        denied_by TEXT,
        reason TEXT,
        FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS audit_events (
        id TEXT PRIMARY KEY,
        actor TEXT NOT NULL CHECK (actor IN ('user', 'mcp_client', 'runtime', 'system')),
        action TEXT NOT NULL,
        target TEXT NOT NULL,
        outcome TEXT NOT NULL CHECK (outcome IN ('success', 'failure', 'denied')),
        detail TEXT,
        timestamp TEXT NOT NULL,
        content_hash TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_project_authorizations_project ON project_authorizations(project_id, status);
      CREATE INDEX IF NOT EXISTS idx_tasks_project_status ON tasks(project_id, status);
      CREATE INDEX IF NOT EXISTS idx_tasks_workflow ON tasks(workflow_id);
      CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);
      CREATE INDEX IF NOT EXISTS idx_workflows_project ON workflows(project_id, status);
      CREATE INDEX IF NOT EXISTS idx_execution_events_task ON execution_events(task_id, timestamp);
      CREATE INDEX IF NOT EXISTS idx_execution_events_type ON execution_events(type, timestamp);
      CREATE INDEX IF NOT EXISTS idx_task_evidence_task ON task_evidence(task_id, created_at);
      CREATE INDEX IF NOT EXISTS idx_sessions_task ON agent_execution_sessions(task_id, status);
      CREATE INDEX IF NOT EXISTS idx_sessions_project_status ON agent_execution_sessions(project_id, status);
      CREATE INDEX IF NOT EXISTS idx_approval_requests_task ON approval_requests(task_id, approved);
      CREATE INDEX IF NOT EXISTS idx_audit_events_timestamp ON audit_events(timestamp);
      CREATE INDEX IF NOT EXISTS idx_audit_events_target ON audit_events(target);
    `,
  },
  {
    version: 2,
    name: "hardening_integrity_and_claims",
    sql: `
      ALTER TABLE task_evidence ADD COLUMN project_id TEXT REFERENCES projects(id) ON DELETE RESTRICT;

      UPDATE task_evidence
      SET project_id = (SELECT project_id FROM tasks WHERE tasks.id = task_evidence.task_id)
      WHERE project_id IS NULL;

      CREATE INDEX IF NOT EXISTS idx_task_evidence_project ON task_evidence(project_id, task_id);

      ALTER TABLE agent_execution_sessions ADD COLUMN executable_sha256 TEXT;

      CREATE UNIQUE INDEX IF NOT EXISTS idx_sessions_unique_active_task
      ON agent_execution_sessions(task_id)
      WHERE status IN ('starting', 'running');
    `,
  },
  {
    version: 3,
    name: "autonomy_intelligence_notifications",
    sql: `
      CREATE TABLE IF NOT EXISTS requirements (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'general',
        priority INTEGER NOT NULL DEFAULT 3,
        scope TEXT NOT NULL DEFAULT 'project',
        weight REAL NOT NULL DEFAULT 1,
        dependencies_json TEXT NOT NULL DEFAULT '[]',
        acceptance_criteria_json TEXT NOT NULL DEFAULT '[]',
        implementation_status TEXT NOT NULL DEFAULT 'NOT_STARTED',
        verification_status TEXT NOT NULL DEFAULT 'NOT_STARTED',
        evidence_refs_json TEXT NOT NULL DEFAULT '[]',
        last_review_json TEXT,
        task_ids_json TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE RESTRICT
      );

      CREATE TABLE IF NOT EXISTS prompt_versions (
        id TEXT PRIMARY KEY,
        task_id TEXT NOT NULL,
        project_id TEXT NOT NULL,
        version INTEGER NOT NULL,
        content TEXT NOT NULL,
        content_hash TEXT NOT NULL,
        generator TEXT NOT NULL,
        created_at TEXT NOT NULL,
        UNIQUE (task_id, version),
        FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE RESTRICT
      );

      CREATE TABLE IF NOT EXISTS review_decisions (
        id TEXT PRIMARY KEY,
        task_id TEXT NOT NULL,
        project_id TEXT NOT NULL,
        requirement_id TEXT,
        reviewer TEXT NOT NULL CHECK (reviewer IN ('local_evidence', 'mcp_client', 'user')),
        outcome TEXT NOT NULL CHECK (outcome IN ('PASS', 'FAIL', 'PARTIALLY_PASS', 'BLOCKED', 'NEEDS_APPROVAL')),
        rationale TEXT NOT NULL,
        evidence_hash TEXT,
        criteria_json TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL,
        FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE RESTRICT,
        FOREIGN KEY (requirement_id) REFERENCES requirements(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS orchestrator_state (
        project_id TEXT PRIMARY KEY,
        workflow_id TEXT,
        mode TEXT NOT NULL CHECK (mode IN ('continuous_project', 'task_completion')),
        phase TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN (
          'idle', 'needs_clarification', 'running', 'paused', 'awaiting_approval',
          'blocked', 'completed', 'cancelled', 'limit_reached'
        )),
        instruction TEXT NOT NULL,
        active_task_id TEXT,
        plan_json TEXT NOT NULL DEFAULT '[]',
        checkpoint_json TEXT NOT NULL DEFAULT '{}',
        iterations INTEGER NOT NULL DEFAULT 0,
        last_error TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE RESTRICT,
        FOREIGN KEY (workflow_id) REFERENCES workflows(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS notification_settings (
        setting_key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS notification_deliveries (
        id TEXT PRIMARY KEY,
        event_key TEXT NOT NULL,
        channel TEXT NOT NULL CHECK (channel IN ('desktop', 'sound', 'telegram')),
        event_type TEXT NOT NULL,
        project_id TEXT,
        task_id TEXT,
        status TEXT NOT NULL CHECK (status IN ('pending', 'delivered', 'failed', 'skipped')),
        attempts INTEGER NOT NULL DEFAULT 1,
        payload_json TEXT NOT NULL DEFAULT '{}',
        last_error TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE (event_key, channel)
      );

      CREATE INDEX IF NOT EXISTS idx_requirements_project ON requirements(project_id, verification_status);
      CREATE INDEX IF NOT EXISTS idx_prompt_versions_task ON prompt_versions(task_id, version);
      CREATE INDEX IF NOT EXISTS idx_review_decisions_task ON review_decisions(task_id, created_at);
      CREATE INDEX IF NOT EXISTS idx_review_decisions_project ON review_decisions(project_id, outcome);
      CREATE INDEX IF NOT EXISTS idx_notification_deliveries_event ON notification_deliveries(event_key, channel);
      CREATE INDEX IF NOT EXISTS idx_notification_deliveries_status ON notification_deliveries(status, created_at);
    `,
  },
  {
    version: 4,
    name: "dashboard_control_center",
    sql: `
      CREATE TABLE IF NOT EXISTS chat_connection_profiles (
        connection_id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        transport TEXT NOT NULL CHECK (transport IN ('stdio', 'loopback_http', 'external_bridge')),
        endpoint TEXT,
        auth_mode TEXT NOT NULL CHECK (auth_mode IN ('none', 'bearer', 'mcp_profile')),
        enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
        secret_reference TEXT,
        last_test_at TEXT,
        last_test_status TEXT,
        last_test_detail TEXT,
        last_success_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        created_by TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS project_agent_bindings (
        binding_id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        chat_connection_id TEXT NOT NULL,
        agent_id TEXT NOT NULL,
        routing_policy TEXT NOT NULL CHECK (routing_policy IN ('exclusive', 'manual_confirm')),
        enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        created_by TEXT NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE RESTRICT,
        FOREIGN KEY (chat_connection_id) REFERENCES chat_connection_profiles(connection_id) ON DELETE RESTRICT
      );

      CREATE UNIQUE INDEX IF NOT EXISTS idx_project_connection_exclusive_binding
      ON project_agent_bindings(project_id, chat_connection_id)
      WHERE enabled = 1 AND routing_policy = 'exclusive';

      CREATE TABLE IF NOT EXISTS binding_audit_events (
        id TEXT PRIMARY KEY,
        binding_id TEXT,
        actor TEXT NOT NULL CHECK (actor IN ('user', 'mcp_client', 'runtime', 'system')),
        action TEXT NOT NULL,
        target TEXT NOT NULL,
        outcome TEXT NOT NULL CHECK (outcome IN ('success', 'failure', 'denied')),
        detail TEXT,
        timestamp TEXT NOT NULL,
        FOREIGN KEY (binding_id) REFERENCES project_agent_bindings(binding_id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS prompt_envelopes (
        prompt_id TEXT PRIMARY KEY,
        prompt_version TEXT NOT NULL,
        content_hash TEXT NOT NULL,
        project_id TEXT NOT NULL,
        chat_connection_id TEXT NOT NULL,
        agent_id TEXT NOT NULL,
        binding_id TEXT NOT NULL,
        task_id TEXT NOT NULL,
        execution_id TEXT NOT NULL,
        received_at TEXT NOT NULL,
        validation_result TEXT NOT NULL CHECK (validation_result IN ('allowed', 'rejected')),
        sanitized_reason TEXT,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE RESTRICT,
        FOREIGN KEY (chat_connection_id) REFERENCES chat_connection_profiles(connection_id) ON DELETE RESTRICT,
        FOREIGN KEY (binding_id) REFERENCES project_agent_bindings(binding_id) ON DELETE RESTRICT,
        FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS prompt_delivery_attempts (
        delivery_id TEXT PRIMARY KEY,
        prompt_id TEXT NOT NULL,
        state TEXT NOT NULL CHECK (state IN ('pending', 'delivered', 'rejected', 'failed')),
        attempts INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        sanitized_error TEXT,
        FOREIGN KEY (prompt_id) REFERENCES prompt_envelopes(prompt_id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS execution_routing_context (
        execution_id TEXT PRIMARY KEY,
        task_id TEXT NOT NULL,
        project_id TEXT NOT NULL,
        chat_connection_id TEXT NOT NULL,
        binding_id TEXT NOT NULL,
        agent_id TEXT NOT NULL,
        routing_policy TEXT NOT NULL CHECK (routing_policy IN ('exclusive', 'manual_confirm')),
        prompt_id TEXT NOT NULL,
        prompt_version TEXT NOT NULL,
        working_dir TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE RESTRICT,
        FOREIGN KEY (chat_connection_id) REFERENCES chat_connection_profiles(connection_id) ON DELETE RESTRICT,
        FOREIGN KEY (binding_id) REFERENCES project_agent_bindings(binding_id) ON DELETE RESTRICT
      );

      CREATE TABLE IF NOT EXISTS app_settings (
        setting_key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        updated_by TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS agent_configs (
        agent_id TEXT PRIMARY KEY,
        enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
        executable_path TEXT,
        permitted_capabilities_json TEXT NOT NULL,
        config_json TEXT NOT NULL DEFAULT '{}',
        updated_at TEXT NOT NULL,
        updated_by TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_bindings_project ON project_agent_bindings(project_id, enabled);
      CREATE INDEX IF NOT EXISTS idx_bindings_connection ON project_agent_bindings(chat_connection_id, enabled);
      CREATE INDEX IF NOT EXISTS idx_binding_audit_binding ON binding_audit_events(binding_id, timestamp);
      CREATE INDEX IF NOT EXISTS idx_prompt_envelopes_project ON prompt_envelopes(project_id, received_at);
      CREATE INDEX IF NOT EXISTS idx_delivery_attempt_state ON prompt_delivery_attempts(state, updated_at);
      CREATE INDEX IF NOT EXISTS idx_routing_context_task ON execution_routing_context(task_id);
    `,
  },
  {
    version: 5,
    name: "prompt_delivery_integrity",
    sql: `
      CREATE TRIGGER IF NOT EXISTS prompt_envelopes_immutable_update
      BEFORE UPDATE ON prompt_envelopes
      BEGIN
        SELECT RAISE(ABORT, 'Prompt envelope is immutable');
      END;

      ALTER TABLE prompt_delivery_attempts RENAME TO prompt_delivery_attempts_v4;

      CREATE TABLE prompt_delivery_attempts (
        delivery_id TEXT PRIMARY KEY,
        prompt_id TEXT NOT NULL,
        state TEXT NOT NULL CHECK (state IN ('pending', 'dispatching', 'delivered', 'rejected', 'failed')),
        attempts INTEGER NOT NULL DEFAULT 0,
        idempotency_key TEXT NOT NULL,
        acknowledgment_id TEXT,
        acknowledgment_hash TEXT,
        dispatch_started_at TEXT,
        acknowledged_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        sanitized_error TEXT,
        FOREIGN KEY (prompt_id) REFERENCES prompt_envelopes(prompt_id) ON DELETE CASCADE,
        UNIQUE (prompt_id, idempotency_key)
      );

      INSERT INTO prompt_delivery_attempts (
        delivery_id,prompt_id,state,attempts,idempotency_key,acknowledgment_id,
        acknowledgment_hash,dispatch_started_at,acknowledged_at,created_at,updated_at,sanitized_error
      )
      SELECT
        delivery_id,prompt_id,
        CASE state WHEN 'delivered' THEN 'delivered' WHEN 'rejected' THEN 'rejected' WHEN 'failed' THEN 'failed' ELSE 'pending' END,
        attempts,
        'legacy:' || delivery_id,
        NULL,NULL,NULL,NULL,created_at,updated_at,sanitized_error
      FROM prompt_delivery_attempts_v4;

      DROP TABLE prompt_delivery_attempts_v4;

      CREATE INDEX IF NOT EXISTS idx_delivery_attempt_state ON prompt_delivery_attempts(state, updated_at);
      CREATE INDEX IF NOT EXISTS idx_delivery_attempt_prompt ON prompt_delivery_attempts(prompt_id, updated_at);

      CREATE TRIGGER IF NOT EXISTS execution_routing_context_immutable_update
      BEFORE UPDATE ON execution_routing_context
      BEGIN
        SELECT RAISE(ABORT, 'Execution routing context is immutable');
      END;
    `,
  },
  {
    version: 6,
    name: "prompt_delivery_recovery_states",
    sql: `
      ALTER TABLE prompt_delivery_attempts RENAME TO prompt_delivery_attempts_v5;

      CREATE TABLE prompt_delivery_attempts (
        delivery_id TEXT PRIMARY KEY,
        prompt_id TEXT NOT NULL,
        state TEXT NOT NULL CHECK (state IN (
          'queued','pending','dispatching','delivered','failed','retry_wait','rejected','cancelled'
        )),
        attempts INTEGER NOT NULL DEFAULT 0,
        idempotency_key TEXT NOT NULL,
        acknowledgment_id TEXT,
        acknowledgment_hash TEXT,
        dispatch_started_at TEXT,
        acknowledged_at TEXT,
        backoff_until_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        sanitized_error TEXT,
        FOREIGN KEY (prompt_id) REFERENCES prompt_envelopes(prompt_id) ON DELETE CASCADE,
        UNIQUE (prompt_id, idempotency_key)
      );

      INSERT INTO prompt_delivery_attempts (
        delivery_id,prompt_id,state,attempts,idempotency_key,acknowledgment_id,
        acknowledgment_hash,dispatch_started_at,acknowledged_at,backoff_until_at,
        created_at,updated_at,sanitized_error
      )
      SELECT
        delivery_id,prompt_id,
        CASE state
          WHEN 'pending' THEN 'queued'
          ELSE state
        END,
        attempts,idempotency_key,acknowledgment_id,acknowledgment_hash,
        dispatch_started_at,acknowledged_at,NULL,created_at,updated_at,sanitized_error
      FROM prompt_delivery_attempts_v5;

      DROP TABLE prompt_delivery_attempts_v5;

      CREATE INDEX IF NOT EXISTS idx_delivery_attempt_state ON prompt_delivery_attempts(state, updated_at);
      CREATE INDEX IF NOT EXISTS idx_delivery_attempt_prompt ON prompt_delivery_attempts(prompt_id, updated_at);
      CREATE INDEX IF NOT EXISTS idx_delivery_attempt_backoff ON prompt_delivery_attempts(backoff_until_at);
    `,
  },
];
