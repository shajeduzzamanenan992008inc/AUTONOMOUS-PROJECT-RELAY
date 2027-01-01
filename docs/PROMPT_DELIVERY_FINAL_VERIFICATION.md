# Prompt Delivery Final Verification

Migration 6 implements queued, pending, dispatching, delivered, failed, retry_wait, cancelled and rejected
states. Tests verify lifecycle, retry limit, duplicate retry and crash reconciliation. No false delivered
state is produced without completed adapter acknowledgement.
