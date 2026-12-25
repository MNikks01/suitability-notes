-- Load-test data on a scratch database (after migrations): one key (sn_load_test_key), 2,000 clients and 50,000 notes,
-- 40,000 of them approved and 10,000 in review, each with two versions.
BEGIN;
INSERT INTO api_keys (id, name, key_hash) VALUES (1, 'load', encode(sha256('sn_load_test_key'::bytea), 'hex'));
SELECT setval('api_keys_id_seq', 1);
INSERT INTO clients (api_key_id, label, age, annual_income, net_worth, liquid_net_worth, experience, risk_tolerance, time_horizon_years,
  liquidity_needs, objective)
SELECT 1, 'Household ' || g, 30 + g % 50, 60000 + g * 10, 500000 + g * 100, 100000 + g * 50, (ARRAY['limited', 'good', 'extensive'])[1 + g % 3],
  (ARRAY['conservative', 'moderate', 'growth', 'aggressive'])[1 + g % 4], 3 + g % 20, (ARRAY['low', 'medium', 'high'])[1 + g % 3],
  (ARRAY['preservation', 'income', 'growth'])[1 + g % 3]
FROM generate_series(1, 2000) g;
INSERT INTO notes (api_key_id, client_id, status, recommendation, profile, flags, drafted_by, approved_version, approved_by, approved_at, acknowledged)
SELECT 1, 1 + g % 2000, CASE WHEN g % 5 = 0 THEN 'review' ELSE 'approved' END,
  jsonb_build_object('kind', 'trade', 'product', 'Fund ' || g % 300, 'productRisk', (ARRAY['low', 'medium', 'high'])[1 + g % 3],
    'amount', 10000 + g % 50000, 'liquidity', 'daily', 'lockupYears', 0, 'complex', false, 'rationale', 'Diversifies the portfolio.'),
  jsonb_build_object('age', 50, 'annualIncome', 120000, 'netWorth', 900000, 'liquidNetWorth', 250000, 'experience', 'good',
    'riskTolerance', 'moderate', 'timeHorizonYears', 10, 'liquidityNeeds', 'low', 'objective', 'growth'),
  CASE WHEN g % 3 = 2 THEN '[{"code":"risk_above_tolerance","level":"warn","message":"A high-risk product."}]'::jsonb ELSE '[]'::jsonb END,
  'template', CASE WHEN g % 5 = 0 THEN NULL ELSE 2 END, CASE WHEN g % 5 = 0 THEN NULL ELSE 'Load' END,
  CASE WHEN g % 5 = 0 THEN NULL ELSE now() END, '{}'
FROM generate_series(1, 50000) g;
INSERT INTO note_versions (note_id, version, text, author)
SELECT n.id, v, 'Suitability note ' || n.id || E'\n' || repeat('A line of the note that explains why it fits. ', 30), CASE v WHEN 1 THEN 'template' ELSE 'advisor' END
FROM notes n, generate_series(1, 2) v;
COMMIT;
ANALYZE;
