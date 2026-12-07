-- Operational branch treasury, not a statutory general ledger. Opening balances are intentionally absent.
BEGIN;

CREATE TABLE ledge_erp.expense_account (
 branch_id uuid NOT NULL REFERENCES ledge_erp.branch,
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 code text NOT NULL CHECK(char_length(btrim(code)) BETWEEN 1 AND 50),
 name text NOT NULL CHECK(char_length(btrim(name)) BETWEEN 1 AND 100),
 category text NOT NULL CHECK(char_length(btrim(category)) BETWEEN 1 AND 80),
 active boolean NOT NULL DEFAULT true,
 PRIMARY KEY(branch_id,id),
 UNIQUE(branch_id,code)
);
CREATE TABLE ledge_erp.expense (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 branch_id uuid NOT NULL,
 account_id uuid NOT NULL,
 booked_by text NOT NULL,
 account_code text NOT NULL, account_name text NOT NULL, category text NOT NULL,
 amount_cents bigint NOT NULL CHECK(amount_cents BETWEEN 1 AND 999999999999),
 note text NOT NULL CHECK(char_length(note) BETWEEN 1 AND 300),
 business_date date NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(branch_id,account_id) REFERENCES ledge_erp.expense_account(branch_id,id),
 FOREIGN KEY(branch_id,booked_by) REFERENCES ledge_erp.member(branch_id,login)
);
CREATE INDEX expense_branch_day_idx ON ledge_erp.expense(branch_id,business_date);
CREATE INDEX expense_account_day_idx ON ledge_erp.expense(branch_id,account_id,business_date);
CREATE INDEX remittance_report_day_idx ON ledge_erp.remittance(branch_id,business_date);
ALTER TABLE ledge_erp.expense_account ENABLE ROW LEVEL SECURITY;
ALTER TABLE ledge_erp.expense ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ledge_erp.expense_account, ledge_erp.expense FROM PUBLIC,anon,authenticated,service_role,ledge_runtime;

CREATE FUNCTION ledge_erp.post_expense(p_actor text,p_branch uuid,p_key uuid,p_input jsonb)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE
 v_account ledge_erp.expense_account%ROWTYPE;
 v_old ledge_erp.command_log%ROWTYPE;
 v_id uuid; v_amount bigint; v_funds numeric; v_note text; v_result jsonb;
 v_today date := (CURRENT_TIMESTAMP AT TIME ZONE 'Africa/Cairo')::date;
BEGIN
 IF p_key IS NULL OR jsonb_typeof(p_input) IS DISTINCT FROM 'object'
   OR NOT coalesce(p_input->>'account','') ~* '^[[:xdigit:]]{8}(-[[:xdigit:]]{4}){3}-[[:xdigit:]]{12}$'
   OR NOT coalesce(p_input->>'amountCents','') ~ '^[1-9][0-9]{0,11}$'
   OR jsonb_typeof(p_input->'amountCents') IS DISTINCT FROM 'number'
   OR jsonb_typeof(p_input->'note') IS DISTINCT FROM 'string'
 THEN RAISE EXCEPTION 'Invalid expense input' USING ERRCODE='22023'; END IF;
 v_note:=btrim(p_input->>'note');
 IF char_length(v_note) NOT BETWEEN 1 AND 300 OR v_note~'[[:cntrl:]]'
 THEN RAISE EXCEPTION 'A valid expense description is required' USING ERRCODE='22023'; END IF;
 IF NOT EXISTS(SELECT 1 FROM ledge_erp.member m WHERE m.branch_id=p_branch AND m.login=p_actor AND m.active AND m.role='manager' FOR SHARE)
 THEN RAISE EXCEPTION 'Branch expense posting denied' USING ERRCODE='42501'; END IF;
 -- Serialize with remittances and other expense postings in this branch.
 PERFORM pg_advisory_xact_lock(hashtextextended('ledge-erp:'||p_branch::text,901));
 SELECT * INTO v_old FROM ledge_erp.command_log WHERE branch_id=p_branch AND actor=p_actor AND request_key=p_key;
 IF FOUND THEN
  IF v_old.action<>'expense' OR v_old.input<>p_input
  THEN RAISE EXCEPTION 'Operation key already used' USING ERRCODE='23505'; END IF;
  RETURN v_old.result||jsonb_build_object('replayed',true);
 END IF;
 SELECT * INTO v_account FROM ledge_erp.expense_account
 WHERE branch_id=p_branch AND id=(p_input->>'account')::uuid AND active FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Expense account is not active in this branch' USING ERRCODE='22023'; END IF;
 v_amount:=(p_input->>'amountCents')::bigint;
 v_funds:=coalesce((SELECT sum(amount_cents) FROM ledge_erp.remittance
   WHERE branch_id=p_branch AND business_date<=v_today),0)
 -coalesce((SELECT sum(amount_cents) FROM ledge_erp.expense
   WHERE branch_id=p_branch AND business_date<=v_today),0);
 IF v_amount>v_funds THEN RAISE EXCEPTION 'Insufficient recorded treasury funds' USING ERRCODE='23514', CONSTRAINT='expense_treasury_funds'; END IF;
 INSERT INTO ledge_erp.expense(branch_id,account_id,booked_by,account_code,account_name,category,amount_cents,note,business_date)
 VALUES(p_branch,v_account.id,p_actor,v_account.code,v_account.name,v_account.category,v_amount,v_note,v_today)
 RETURNING id INTO v_id;
 v_result:=jsonb_build_object('expenseId',v_id,'recordedFundsCents',v_funds-v_amount);
 INSERT INTO ledge_erp.command_log(branch_id,actor,request_key,action,input,result)
 VALUES(p_branch,p_actor,p_key,'expense',p_input,v_result);
 RETURN v_result;
END;
$fn$;

CREATE FUNCTION ledge_erp.finance_report(p_actor text,p_branch uuid,p_from date,p_through date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE v_report jsonb;
BEGIN
 IF p_from IS NULL OR p_through IS NULL OR NOT isfinite(p_from) OR NOT isfinite(p_through)
   OR (p_through-p_from) NOT BETWEEN 0 AND 366
 THEN RAISE EXCEPTION 'Invalid reporting period' USING ERRCODE='22023'; END IF;
 WITH scoped AS MATERIALIZED (
  SELECT b.id,b.code,b.name FROM ledge_erp.report_scope(p_actor,p_branch) s JOIN ledge_erp.branch b ON b.id=s.branch_id
 ), cash_in AS (
  SELECT r.branch_id,sum(r.amount_cents) FILTER(WHERE r.business_date>=p_from) AS period,sum(r.amount_cents) AS thru
  FROM scoped s JOIN ledge_erp.remittance r ON r.branch_id=s.id WHERE r.business_date<=p_through GROUP BY r.branch_id
 ), cash_out AS (
  SELECT e.branch_id,sum(e.amount_cents) FILTER(WHERE e.business_date>=p_from) AS period,sum(e.amount_cents) AS thru
  FROM scoped s JOIN ledge_erp.expense e ON e.branch_id=s.id WHERE e.business_date<=p_through GROUP BY e.branch_id
 ), branches AS MATERIALIZED (
  SELECT s.id,s.code,s.name,coalesce(i.period,0) AS inflow,coalesce(o.period,0) AS expense,
  coalesce(i.period,0)-coalesce(o.period,0) AS net,coalesce(i.thru,0)-coalesce(o.thru,0) AS funds
  FROM scoped s LEFT JOIN cash_in i ON i.branch_id=s.id LEFT JOIN cash_out o ON o.branch_id=s.id
 ), period_expenses AS MATERIALIZED (
  SELECT e.* FROM scoped s JOIN ledge_erp.expense e ON e.branch_id=s.id
  WHERE e.business_date BETWEEN p_from AND p_through
 ), account_totals AS (
  SELECT branch_id,account_id,count(*) AS quantity,sum(amount_cents) AS cents FROM period_expenses GROUP BY branch_id,account_id
 ), accounts AS (
  SELECT a.*,s.name AS branch_name,coalesce(t.quantity,0) AS quantity,coalesce(t.cents,0) AS cents
  FROM scoped s JOIN ledge_erp.expense_account a ON a.branch_id=s.id
  LEFT JOIN account_totals t ON t.branch_id=a.branch_id AND t.account_id=a.id
 ), categories AS (
  SELECT e.branch_id,s.name AS branch_name,e.category,count(*) AS quantity,sum(e.amount_cents) AS cents
  FROM period_expenses e JOIN scoped s ON s.id=e.branch_id GROUP BY e.branch_id,s.name,e.category
 ), movements AS MATERIALIZED (
  SELECT e.id,e.branch_id,s.name AS branch_name,e.business_date,e.recorded_at,'expense'::text AS kind,
   e.account_id,e.account_name,e.category,e.amount_cents,e.note,NULL::text AS rep
  FROM period_expenses e JOIN scoped s ON s.id=e.branch_id
  UNION ALL
  SELECT r.id,r.branch_id,s.name,r.business_date,r.recorded_at,'remittance',NULL::uuid,NULL::text,NULL::text,
   r.amount_cents,NULL::text,r.rep
  FROM scoped s JOIN ledge_erp.remittance r ON r.branch_id=s.id
  WHERE r.business_date BETWEEN p_from AND p_through
 ), displayed AS (
  SELECT * FROM movements ORDER BY business_date DESC,recorded_at DESC,id DESC,kind LIMIT 500
 ), counts AS (SELECT count(*) AS n FROM movements)
 SELECT jsonb_build_object(
  'from',p_from,'through',p_through,'fundsThrough',p_through,'includesOpeningBalance',false,
  'totals',(SELECT jsonb_build_object('inflowCents',coalesce(sum(inflow),0),'expenseCents',coalesce(sum(expense),0),
    'netCents',coalesce(sum(net),0),'recordedFundsCents',coalesce(sum(funds),0)) FROM branches),
  'branches',coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'code',code,'name',name,'inflowCents',inflow,
    'expenseCents',expense,'netCents',net,'recordedFundsCents',funds) ORDER BY name,id) FROM branches),'[]'::jsonb),
  'accounts',coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'branchId',branch_id,'branchName',branch_name,'code',code,
    'name',name,'category',category,'active',active,'expenseCount',quantity,'expenseCents',cents)
    ORDER BY branch_name,code,id) FROM accounts),'[]'::jsonb),
  'categories',coalesce((SELECT jsonb_agg(jsonb_build_object('branchId',branch_id,'branchName',branch_name,
    'category',category,'expenseCount',quantity,'expenseCents',cents) ORDER BY branch_name,category,branch_id)
    FROM categories),'[]'::jsonb),
  'movements',coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'branchId',branch_id,'branchName',branch_name,'date',business_date,
    'kind',kind,'accountId',account_id,'accountName',account_name,'category',category,'amountCents',amount_cents,'note',note,'rep',rep)
    ORDER BY business_date DESC,recorded_at DESC,id DESC,kind) FROM displayed),'[]'::jsonb),
  'movementCount',counts.n,'truncated',counts.n>500
 ) INTO v_report FROM counts;
 RETURN v_report;
END;
$fn$;

-- Account statements have their own pagination, independent of the 500 combined movement preview.
CREATE FUNCTION ledge_erp.finance_account_statement(p_actor text,p_branch uuid,p_account uuid,p_from date,p_through date,p_offset integer DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE v_account ledge_erp.expense_account%ROWTYPE; v_result jsonb;
BEGIN
 IF p_branch IS NULL OR p_account IS NULL OR p_offset IS NULL OR p_offset<0
   OR p_from IS NULL OR p_through IS NULL OR NOT isfinite(p_from) OR NOT isfinite(p_through)
   OR (p_through-p_from) NOT BETWEEN 0 AND 366
 THEN RAISE EXCEPTION 'Invalid expense statement filters' USING ERRCODE='22023'; END IF;
 PERFORM x.branch_id FROM ledge_erp.report_scope(p_actor,p_branch) x;
 SELECT * INTO v_account FROM ledge_erp.expense_account a WHERE a.branch_id=p_branch AND a.id=p_account;
 IF NOT FOUND THEN RAISE EXCEPTION 'Expense account not found in branch' USING ERRCODE='22023'; END IF;
 WITH items AS MATERIALIZED (
  SELECT e.id,e.business_date,e.recorded_at,e.category,e.account_name,e.amount_cents,e.note
  FROM ledge_erp.expense e WHERE e.branch_id=p_branch AND e.account_id=p_account AND e.business_date BETWEEN p_from AND p_through
 ), page AS (
  SELECT * FROM items ORDER BY business_date DESC,recorded_at DESC,id DESC OFFSET p_offset LIMIT 100
 ), totals AS (SELECT count(*) AS n,coalesce(sum(amount_cents),0) AS cents FROM items)
 SELECT jsonb_build_object(
  'from',p_from,'through',p_through,'branchId',p_branch,'accountId',p_account,
  'code',v_account.code,'name',v_account.name,'category',v_account.category,
  'offset',p_offset,'nextOffset',CASE WHEN p_offset::bigint+100<n THEN p_offset::bigint+100 END,
  'movementCount',n,'expenseCents',cents,'movements',
  coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'date',business_date,'category',category,
  'accountName',account_name,'amountCents',amount_cents,'note',note)
  ORDER BY business_date DESC,recorded_at DESC,id DESC) FROM page),'[]'::jsonb)
 ) INTO v_result FROM totals;
 RETURN v_result;
END;
$fn$;

REVOKE ALL ON FUNCTION ledge_erp.post_expense(text,uuid,uuid,jsonb),ledge_erp.finance_report(text,uuid,date,date),
 ledge_erp.finance_account_statement(text,uuid,uuid,date,date,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION ledge_erp.post_expense(text,uuid,uuid,jsonb),ledge_erp.finance_report(text,uuid,date,date),
 ledge_erp.finance_account_statement(text,uuid,uuid,date,date,integer) TO ledge_runtime;
COMMIT;
