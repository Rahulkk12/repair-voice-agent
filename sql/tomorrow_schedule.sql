SELECT t.name AS technician, s.slot, v.id AS visit_id, c.name AS customer, v.appliance, v.status
FROM schedule s
JOIN demo_runs r ON r.id = s.run_id
JOIN technicians t ON (t.run_id,t.id) = (s.run_id,s.technician_id)
JOIN visits v ON (v.run_id,v.id) = (s.run_id,s.visit_id)
JOIN customers c ON (c.run_id,c.id) = (v.run_id,v.customer_id)
WHERE s.run_id = $1
  AND r.visit_date = (now() AT TIME ZONE 'Asia/Kolkata')::date + 1
ORDER BY t.name, s.slot;
