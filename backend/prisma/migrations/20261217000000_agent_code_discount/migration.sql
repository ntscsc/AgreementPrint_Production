-- Preserve explicitly saved values, including zero, on reruns.
UPDATE pricing_revisions
SET configuration = configuration::jsonb || '{"agentCodeDiscountPaise":3000}'::jsonb
WHERE NOT (configuration::jsonb ? 'agentCodeDiscountPaise');
