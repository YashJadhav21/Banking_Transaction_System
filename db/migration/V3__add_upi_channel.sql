-- =============================================================================
-- V3: add UPI as a transaction channel
-- =============================================================================
-- UPI payments reach the bank through their own switch, so they are reported as a
-- channel of their own rather than as MOBILE. A CHECK constraint cannot be edited
-- in place: drop it and add it again with the new value (same name, so error
-- mapping and documentation stay valid).
ALTER TABLE transaction DROP CONSTRAINT chk_transaction_channel;

ALTER TABLE transaction ADD CONSTRAINT chk_transaction_channel
    CHECK (channel IN ('ATM', 'INTERNET', 'MOBILE', 'UPI', 'BRANCH'));
