-- Match the case-insensitive referral lookup even during concurrent admin writes.
CREATE UNIQUE INDEX "brokers_agentCode_lower_key" ON "brokers" (lower("agentCode"));
