-- Ledge ERP pilot only. Do not apply to Premier or to the hosted Ledge demo.
BEGIN;
CREATE SCHEMA ledge_erp;
REVOKE ALL ON SCHEMA ledge_erp FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE ON SCHEMA ledge_erp TO ledge_runtime;
CREATE TABLE ledge_erp.branch (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), code text NOT NULL UNIQUE, name text NOT NULL
);
CREATE TABLE ledge_erp.member (
 branch_id uuid REFERENCES ledge_erp.branch,
 login text NOT NULL REFERENCES ledge_kitchen.users(login),
 role text NOT NULL CHECK(role IN ('rep','cashier','manager')),
 active boolean NOT NULL DEFAULT true,
 PRIMARY KEY(branch_id,login)
);
CREATE TABLE ledge_erp.customer (
 branch_id uuid REFERENCES ledge_erp.branch,
 id uuid NOT NULL DEFAULT gen_random_uuid(), name text NOT NULL, PRIMARY KEY(branch_id,id)
);
CREATE TABLE ledge_erp.vehicle (
 branch_id uuid REFERENCES ledge_erp.branch,
 id uuid NOT NULL DEFAULT gen_random_uuid(), label text NOT NULL, rep text NOT NULL,
 PRIMARY KEY(branch_id,id), FOREIGN KEY(branch_id,rep) REFERENCES ledge_erp.member(branch_id,login)
);
CREATE TABLE ledge_erp.product (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), sku text NOT NULL UNIQUE, name text NOT NULL,
 boxes_per_carton integer NOT NULL CHECK(boxes_per_carton BETWEEN 1 AND 1000)
);
CREATE TABLE ledge_erp.price (
 branch_id uuid REFERENCES ledge_erp.branch, product_id uuid REFERENCES ledge_erp.product,
 channel text CHECK(channel IN ('wholesale','retail')), unit text CHECK(unit IN ('box','carton')),
 effective date NOT NULL, cents bigint NOT NULL CHECK(cents BETWEEN 0 AND 100000000),
 PRIMARY KEY(branch_id,product_id,channel,unit,effective)
);
CREATE TABLE ledge_erp.lot (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), product_id uuid NOT NULL REFERENCES ledge_erp.product,
 code text NOT NULL UNIQUE, expires date NOT NULL, released boolean NOT NULL DEFAULT false
);
CREATE TABLE ledge_erp.van_stock (
 branch_id uuid NOT NULL, van_id uuid NOT NULL, lot_id uuid REFERENCES ledge_erp.lot,
 boxes bigint NOT NULL CHECK(boxes>=0), PRIMARY KEY(branch_id,van_id,lot_id),
 FOREIGN KEY(branch_id,van_id) REFERENCES ledge_erp.vehicle(branch_id,id)
);
CREATE TABLE ledge_erp.invoice (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), branch_id uuid NOT NULL, van_id uuid NOT NULL,
 customer_id uuid NOT NULL, rep text NOT NULL, channel text NOT NULL CHECK(channel IN ('wholesale','retail')),
 business_date date NOT NULL, total_cents bigint NOT NULL CHECK(total_cents>=0),
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(branch_id,van_id) REFERENCES ledge_erp.vehicle(branch_id,id),
 FOREIGN KEY(branch_id,customer_id) REFERENCES ledge_erp.customer(branch_id,id),
 FOREIGN KEY(branch_id,rep) REFERENCES ledge_erp.member(branch_id,login),
 UNIQUE(branch_id,id)
);
CREATE TABLE ledge_erp.invoice_line (
 invoice_id uuid REFERENCES ledge_erp.invoice(id), position integer CHECK(position BETWEEN 1 AND 30),
 product_id uuid NOT NULL REFERENCES ledge_erp.product, unit text NOT NULL CHECK(unit IN ('box','carton')),
 quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 1000), boxes bigint NOT NULL CHECK(boxes>0),
 unit_cents bigint NOT NULL CHECK(unit_cents>=0), price_date date NOT NULL,
 PRIMARY KEY(invoice_id,position)
);
CREATE TABLE ledge_erp.stock_issue (
 invoice_id uuid NOT NULL, position integer NOT NULL, lot_id uuid REFERENCES ledge_erp.lot,
 boxes bigint NOT NULL CHECK(boxes>0), PRIMARY KEY(invoice_id,position,lot_id),
 FOREIGN KEY(invoice_id,position) REFERENCES ledge_erp.invoice_line(invoice_id,position)
);
CREATE TABLE ledge_erp.receipt (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), branch_id uuid NOT NULL, invoice_id uuid NOT NULL,
 collected_by text NOT NULL, amount_cents bigint NOT NULL CHECK(amount_cents>0),
 business_date date NOT NULL, recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(branch_id,invoice_id) REFERENCES ledge_erp.invoice(branch_id,id),
 FOREIGN KEY(branch_id,collected_by) REFERENCES ledge_erp.member(branch_id,login)
);
CREATE INDEX receipt_invoice_idx ON ledge_erp.receipt(branch_id,invoice_id);
CREATE INDEX receipt_rep_idx ON ledge_erp.receipt(branch_id,collected_by);
CREATE TABLE ledge_erp.remittance (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), branch_id uuid NOT NULL, rep text NOT NULL,
 received_by text NOT NULL, amount_cents bigint NOT NULL CHECK(amount_cents>0),
 business_date date NOT NULL, recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(branch_id,rep) REFERENCES ledge_erp.member(branch_id,login),
 FOREIGN KEY(branch_id,received_by) REFERENCES ledge_erp.member(branch_id,login),
 CHECK(rep<>received_by)
);
CREATE INDEX remittance_rep_idx ON ledge_erp.remittance(branch_id,rep);
CREATE TABLE ledge_erp.command_log (
 branch_id uuid NOT NULL, actor text NOT NULL, request_key uuid NOT NULL, action text NOT NULL,
 input jsonb NOT NULL, result jsonb NOT NULL, recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(branch_id,actor,request_key),
 FOREIGN KEY(branch_id,actor) REFERENCES ledge_erp.member(branch_id,login)
);

DO $block$ DECLARE tab record; BEGIN
 FOR tab IN SELECT tablename FROM pg_catalog.pg_tables WHERE schemaname='ledge_erp' LOOP
  EXECUTE pg_catalog.format('ALTER TABLE ledge_erp.%I ENABLE ROW LEVEL SECURITY',tab.tablename);
 END LOOP;
END $block$;
REVOKE ALL ON ALL TABLES IN SCHEMA ledge_erp FROM PUBLIC,anon,authenticated,service_role,ledge_runtime;

-- The caller is the private authenticated Ledge server. Never accept p_actor from browser JSON.
CREATE FUNCTION ledge_erp.post(p_actor text,p_branch uuid,p_key uuid,p_action text,p_input jsonb)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $post$
DECLARE
 v_role text;
 v_today date := (CURRENT_TIMESTAMP AT TIME ZONE 'Africa/Cairo')::date;
 v_old ledge_erp.command_log%ROWTYPE;
 v_van ledge_erp.vehicle%ROWTYPE;
 v_invoice ledge_erp.invoice%ROWTYPE;
 v_product ledge_erp.product%ROWTYPE;
 v_price ledge_erp.price%ROWTYPE;
 v_line jsonb; v_lot record; v_unit text; v_channel text; v_rep text;
 v_id uuid; v_customer uuid; v_qty integer; v_boxes bigint; v_remaining bigint; v_take bigint;
 v_pos int:=0; v_total bigint:=0; v_amount bigint; v_due bigint; v_held bigint;
 v_result jsonb;
BEGIN
 IF p_key IS NULL OR p_action IS NULL OR p_input IS NULL OR jsonb_typeof(p_input)<>'object' THEN
  RAISE EXCEPTION 'Invalid ERP operation' USING ERRCODE='22023';
 END IF;
 SELECT role INTO v_role FROM ledge_erp.member WHERE branch_id=p_branch AND login=p_actor AND active FOR SHARE;
 IF v_role IS NULL THEN RAISE EXCEPTION 'Branch access denied' USING ERRCODE='42501'; END IF;
 -- Serialize postings in this branch to keep stock allocation and branch cash reconciliation atomic across devices.
 PERFORM pg_advisory_xact_lock(hashtextextended('ledge-erp:'||p_branch::text,901));
 SELECT * INTO v_old FROM ledge_erp.command_log
 WHERE branch_id=p_branch AND actor=p_actor AND request_key=p_key;
 IF FOUND THEN
  IF v_old.action<>p_action OR v_old.input<>p_input THEN RAISE EXCEPTION 'Operation key already used' USING ERRCODE='23505'; END IF;
  RETURN v_old.result||jsonb_build_object('replayed',true);
 END IF;
 IF p_action='invoice' THEN
  IF v_role NOT IN ('rep','manager') THEN RAISE EXCEPTION 'Invoice not permitted' USING ERRCODE='42501';END IF;
  SELECT * INTO v_van FROM ledge_erp.vehicle WHERE branch_id=p_branch AND id=(p_input->>'vehicle')::uuid;
  v_customer:=(p_input->>'customer')::uuid;
  IF v_van.id IS NULL OR (v_role='rep' AND v_van.rep<>p_actor)
     OR NOT EXISTS(SELECT 1 FROM ledge_erp.member WHERE branch_id=p_branch AND login=v_van.rep AND role='rep' AND active)
     OR NOT EXISTS(SELECT 1 FROM ledge_erp.customer WHERE branch_id=p_branch AND id=v_customer) THEN
   RAISE EXCEPTION 'Vehicle or customer is not assigned to this branch and actor' USING ERRCODE='42501';
  END IF;
  v_channel:=p_input->>'channel';
  IF v_channel IS NULL OR v_channel NOT IN ('wholesale','retail') OR jsonb_typeof(p_input->'lines') IS DISTINCT FROM 'array' THEN
   RAISE EXCEPTION 'Invalid channel or lines' USING ERRCODE='22023';
  END IF;
  IF jsonb_array_length(p_input->'lines') NOT BETWEEN 1 AND 30 THEN RAISE EXCEPTION 'Invalid line count' USING ERRCODE='22023'; END IF;
  INSERT INTO ledge_erp.invoice(branch_id,van_id,customer_id,rep,channel,business_date,total_cents)
   VALUES(p_branch,v_van.id,v_customer,v_van.rep,v_channel,v_today,0) RETURNING id INTO v_id;
  FOR v_line IN SELECT value FROM jsonb_array_elements(p_input->'lines') LOOP
   v_pos:=v_pos+1; v_unit:=v_line->>'unit';
   IF jsonb_typeof(v_line->'quantity') IS DISTINCT FROM 'number' OR NOT coalesce(v_line->>'quantity','')~'^[1-9][0-9]{0,3}$'
      OR v_unit IS NULL OR v_unit NOT IN ('box','carton') THEN RAISE EXCEPTION 'Invalid quantity or unit' USING ERRCODE='22023'; END IF;
   v_qty:=(v_line->>'quantity')::int;
   IF v_qty>1000 THEN RAISE EXCEPTION 'Quantity limit exceeded' USING ERRCODE='22023'; END IF;
   SELECT * INTO v_product FROM ledge_erp.product WHERE id=(v_line->>'product')::uuid;
   IF v_product.id IS NULL THEN RAISE EXCEPTION 'Unknown product' USING ERRCODE='22023'; END IF;
   SELECT * INTO v_price FROM ledge_erp.price WHERE branch_id=p_branch AND product_id=v_product.id AND channel=v_channel AND unit=v_unit AND effective<=v_today ORDER BY effective DESC LIMIT 1;
   IF v_price.product_id IS NULL THEN RAISE EXCEPTION 'No published price for product and unit' USING ERRCODE='22023'; END IF;
   v_boxes:=v_qty::bigint*CASE WHEN v_unit='carton' THEN v_product.boxes_per_carton ELSE 1 END;
   v_remaining:=v_boxes;
   INSERT INTO ledge_erp.invoice_line VALUES(v_id,v_pos,v_product.id,v_unit,v_qty,v_boxes,v_price.cents,v_price.effective);
   FOR v_lot IN
    SELECT vs.lot_id,vs.boxes FROM ledge_erp.van_stock vs JOIN ledge_erp.lot l ON l.id=vs.lot_id
    WHERE vs.branch_id=p_branch AND vs.van_id=v_van.id AND l.product_id=v_product.id AND vs.boxes>0 AND l.released AND l.expires>=v_today
    ORDER BY l.expires,l.id FOR UPDATE OF vs
   LOOP
    EXIT WHEN v_remaining=0;
    v_take:=least(v_remaining,v_lot.boxes);
    UPDATE ledge_erp.van_stock SET boxes=boxes-v_take WHERE branch_id=p_branch AND van_id=v_van.id AND lot_id=v_lot.lot_id;
    INSERT INTO ledge_erp.stock_issue VALUES(v_id,v_pos,v_lot.lot_id,v_take);
    v_remaining:=v_remaining-v_take;
   END LOOP;
   IF v_remaining>0 THEN RAISE EXCEPTION 'Not enough released stock in this vehicle' USING ERRCODE='23514'; END IF;
   v_total:=v_total+v_qty::bigint*v_price.cents;
  END LOOP;
  UPDATE ledge_erp.invoice SET total_cents=v_total WHERE id=v_id;
  v_result:=jsonb_build_object('invoiceId',v_id,'totalCents',v_total,'dueCents',v_total,'businessDate',v_today);

 ELSIF p_action='collect' THEN
  IF v_role NOT IN ('rep','manager') THEN RAISE EXCEPTION 'Collection not permitted' USING ERRCODE='42501'; END IF;
  IF jsonb_typeof(p_input->'amountCents') IS DISTINCT FROM 'number' OR NOT coalesce(p_input->>'amountCents','')~'^[1-9][0-9]{0,11}$'
   THEN RAISE EXCEPTION 'Enter a positive amount in cents' USING ERRCODE='22023'; END IF;
  v_amount:=(p_input->>'amountCents')::bigint;
  SELECT * INTO v_invoice FROM ledge_erp.invoice WHERE branch_id=p_branch AND id=(p_input->>'invoice')::uuid FOR UPDATE;
  IF v_invoice.id IS NULL OR (v_role='rep' AND v_invoice.rep<>p_actor) THEN RAISE EXCEPTION 'Invoice access denied' USING ERRCODE='42501'; END IF;
  SELECT v_invoice.total_cents-coalesce(sum(amount_cents),0) INTO v_due FROM ledge_erp.receipt WHERE branch_id=p_branch AND invoice_id=v_invoice.id;
  IF v_amount>v_due THEN RAISE EXCEPTION 'Collection exceeds invoice balance' USING ERRCODE='23514'; END IF;
  -- Pilot collections are cash handed to the invoice representative, even when a manager records them.
  INSERT INTO ledge_erp.receipt(branch_id,invoice_id,collected_by,amount_cents,business_date)
   VALUES(p_branch,v_invoice.id,v_invoice.rep,v_amount,v_today) RETURNING id INTO v_id;
  v_result:=jsonb_build_object('receiptId',v_id,'invoiceId',v_invoice.id,'dueCents',v_due-v_amount);
 ELSIF p_action='remit' THEN
  IF v_role NOT IN ('manager','cashier') THEN RAISE EXCEPTION 'Treasury access denied' USING ERRCODE='42501'; END IF;
  v_rep:=p_input->>'rep';
  IF v_rep IS NULL OR v_rep=p_actor OR NOT EXISTS(SELECT 1 FROM ledge_erp.member WHERE branch_id=p_branch AND login=v_rep AND role='rep')
   THEN RAISE EXCEPTION 'Invalid remitting representative' USING ERRCODE='42501'; END IF;
  IF jsonb_typeof(p_input->'amountCents') IS DISTINCT FROM 'number' OR NOT coalesce(p_input->>'amountCents','')~'^[1-9][0-9]{0,11}$'
   THEN RAISE EXCEPTION 'Enter a positive amount in cents' USING ERRCODE='22023'; END IF;
  v_amount:=(p_input->>'amountCents')::bigint;
  SELECT coalesce((SELECT sum(amount_cents) FROM ledge_erp.receipt WHERE branch_id=p_branch AND collected_by=v_rep),0)
        -coalesce((SELECT sum(amount_cents) FROM ledge_erp.remittance WHERE branch_id=p_branch AND rep=v_rep),0) INTO v_held;
  IF v_amount>v_held THEN RAISE EXCEPTION 'Remittance exceeds cash held by representative' USING ERRCODE='23514'; END IF;
  INSERT INTO ledge_erp.remittance(branch_id,rep,received_by,amount_cents,business_date)
   VALUES(p_branch,v_rep,p_actor,v_amount,v_today) RETURNING id INTO v_id;
  v_result:=jsonb_build_object('remittanceId',v_id,'heldCents',v_held-v_amount);
 ELSE RAISE EXCEPTION 'Invalid ERP operation' USING ERRCODE='22023'; END IF;
 INSERT INTO ledge_erp.command_log(branch_id,actor,request_key,action,input,result) VALUES(p_branch,p_actor,p_key,p_action,p_input,v_result);
 RETURN v_result;
END;
$post$;

CREATE FUNCTION ledge_erp.branch_summary(p_actor text,p_branch uuid,p_from date,p_through date)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $read$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM ledge_erp.member WHERE branch_id=p_branch AND login=p_actor AND active AND role IN ('manager','cashier')) THEN
  RAISE EXCEPTION 'Branch report access denied' USING ERRCODE='42501';
 END IF;
 IF p_from IS NULL OR p_through IS NULL OR p_through<p_from OR p_through-p_from>366 THEN RAISE EXCEPTION 'Invalid report period' USING ERRCODE='22023'; END IF;
 RETURN jsonb_build_object(
 'from',p_from,'through',p_through,
 'salesCents',coalesce((SELECT sum(total_cents) FROM ledge_erp.invoice WHERE branch_id=p_branch AND business_date BETWEEN p_from AND p_through),0),
 'collectionsCents',coalesce((SELECT sum(amount_cents) FROM ledge_erp.receipt WHERE branch_id=p_branch AND business_date BETWEEN p_from AND p_through),0),
 'remittancesCents',coalesce((SELECT sum(amount_cents) FROM ledge_erp.remittance WHERE branch_id=p_branch AND business_date BETWEEN p_from AND p_through),0),
 'currentReceivableCents',coalesce((SELECT sum(total_cents) FROM ledge_erp.invoice WHERE branch_id=p_branch),0)
   -coalesce((SELECT sum(amount_cents) FROM ledge_erp.receipt WHERE branch_id=p_branch),0));
END;
$read$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA ledge_erp FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION ledge_erp.post(text,uuid,uuid,text,jsonb),ledge_erp.branch_summary(text,uuid,date,date) TO ledge_runtime;
COMMIT;
