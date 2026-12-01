-- =============================================================================
-- V2: account operations used by the staff console
--   * account numbers for newly opened accounts
--   * history of account status changes (who, when, why)
-- =============================================================================

-- New accounts get ACC + 6 digits from this sequence. The demo seed uses
-- ACC000001..ACC001000, so numbering starts after it. (Simulation accounts are
-- ACC9 + 6 digits, i.e. 7 digits, so they can never collide.)
CREATE SEQUENCE account_number_seq START WITH 1001 MAXVALUE 999999;

-- -----------------------------------------------------------------------------
-- ACCOUNT_STATUS_HISTORY - every status change, for audit
-- -----------------------------------------------------------------------------
-- Changing an account's status (e.g. freezing it) is a business event that must be
-- traceable like a transaction: old and new status, the reason, and the staff
-- user who made the change.
CREATE TABLE account_status_history (
    history_id   BIGINT GENERATED ALWAYS AS IDENTITY,
    account_id   VARCHAR(20)  NOT NULL,
    old_status   VARCHAR(10)  NOT NULL,
    new_status   VARCHAR(10)  NOT NULL,
    reason       VARCHAR(200) NOT NULL,
    changed_by   VARCHAR(50)  NOT NULL,
    changed_at   TIMESTAMPTZ  NOT NULL DEFAULT now(),

    CONSTRAINT pk_account_status_history       PRIMARY KEY (history_id),
    CONSTRAINT fk_account_status_history_acc   FOREIGN KEY (account_id)
                                               REFERENCES account (account_id),
    CONSTRAINT chk_account_status_history_old  CHECK (old_status IN ('ACTIVE', 'INACTIVE', 'CLOSED')),
    CONSTRAINT chk_account_status_history_new  CHECK (new_status IN ('ACTIVE', 'INACTIVE', 'CLOSED')),
    CONSTRAINT chk_account_status_history_diff CHECK (old_status <> new_status),
    CONSTRAINT chk_account_status_history_rsn  CHECK (btrim(reason) <> '')
);

-- FK lookup + "status history of account X", newest first.
CREATE INDEX idx_account_status_history_acc ON account_status_history (account_id, changed_at);

COMMENT ON TABLE account_status_history IS 'Audit trail of account status changes made by bank staff.';
