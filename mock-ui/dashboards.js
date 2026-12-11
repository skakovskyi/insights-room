/* Dashboards: configuration, the same way measures and models are.
   A dashboard is a list of blocks. A block is one of a small set of kinds (tiles, a breakdown, a table, a trend...)
   and names the measures and dimensions it shows by their ids. Nothing on a dashboard is drawn by code written for
   that dashboard: one renderer per kind of block reads the declaration, checks it against the catalog, and asks the
   measure engine for the numbers. So a dashboard can be added, changed or retired here like any other object, and a
   measure can be changed without touching the code of any page.
   The same four origins as everywhere else:
   - configuration: DCFG below. Names, questions, captions, which measures go where.
   - the engine: validation, lineage, state, every number, and the sentences assembled from numbers.
   - the source systems and people: reached through lineage, on the pages of the objects themselves.
   Where a chart cannot be said as measures by a dimension, a block may hold SQL (the same escape hatch a measure has).
   This prototype has no database, so the results of the shipped queries are computed from the snapshot in QPROTO. */
const DCFG={
  home:'overview',      // the dashboard the product opens on
  dashboards:[
  {id:'overview',name:'Overview',star:1,surface:'sheet',question:'How is the business doing, part by part?',
    desc:'Revenue and where each $100 of it goes, then one row for each part of the business.',filters:['trade','unit','channel'],
    blocks:[
      {id:'headline',type:'headline',measure:'revenue',also:'net_margin',labels:{revenue:'Revenue'}},
      {id:'revenue',type:'hero',width:'third',measure:'revenue'},
      {id:'hundred',type:'share',width:'two_thirds',title:'Where each $100 of revenue goes',whole:'qb_revenue',parts:['cost_of_goods_sold','operating_expenses'],rest:'left as profit',
        labels:{cost_of_goods_sold:'doing the work',operating_expenses:'running the business'}},
      {id:'parts',type:'scorecard',first_column:'Part of the business',labels:{booked_call_rate:'Booking rate'},rows:[
        {dashboard:'demand',much:'calls',well:'cost_per_booked_job',also:['marketing_share_of_revenue','new_customers']},
        {dashboard:'booking',much:'booked_calls',well:'booked_call_rate',also:['missed_call_rate','uncontacted_lead_share','close_rate','average_replacement_sale']},
        {dashboard:'work',much:'completed_jobs',well:'callback_rate',also:['average_service_ticket'],mix:'revenue',mix_by:'work_kind'},
        {dashboard:'cash',much:'collected',well:'days_sales_outstanding',also:['collection_rate']},
        {dashboard:'profit',much:'net_profit',well:'gross_margin',also:['overhead_share','net_margin']},
        {section:'What the flow runs on',dashboard:'customers',much:'active_memberships',well:'renewal_rate',also:['returning_revenue_share','agreement_attach_rate','tech_lead_rate']},
        {dashboard:'team',much:'technicians_working',well:'revenue_per_technician',also:['jobs_per_technician_day']}]},
      {id:'trust',type:'strip',title:'Data health',measures:['books_variance','jobs_without_technician','unattributed_job_share'],dashboard:'health'}]},

  {id:'changed',name:'What changed',star:1,question:'What moved apart from the business as a whole?',filters:['trade','unit','channel'],
    blocks:[
      {id:'movers',type:'movers',measure:'revenue',count:'completed_jobs',across:['channel','job_type','technician','unit'],apart:15,at_least:20000,top:6}]},

  {id:'demand',name:'Demand',star:1,question:'Is work coming in, and what does it cost to get?',
    desc:'Calls and purchased leads arriving from every channel, and the marketing behind them.',filters:['trade','unit','channel'],
    blocks:[
      {id:'tiles',type:'tiles',measures:['calls','marketing_share_of_revenue','cost_per_booked_job','new_customers','acquisition_cost']},
      {id:'job_cost',type:'breakdown',width:'third',measure:'cost_per_booked_job',by:'channel',sort:'smallest',detail:['paid_channel_jobs','marketing_spend'],
        note:'Lower is better. Spend over completed jobs from the channel.'},
      {id:'lead_cost',type:'breakdown',width:'third',measure:'cost_per_lead',by:'channel',sort:'smallest',detail:['leads'],
        note:'The same channels ranked by what a lead costs. Cheap leads are not always cheap jobs.'},
      {id:'new_cost',type:'breakdown',width:'third',measure:'acquisition_cost',by:'channel',sort:'smallest',detail:['new_customers'],
        note:'Spend over new customers only. Repeat work is not counted against the channel that first found the customer.'},
      {id:'channels',type:'table',title:'Every channel',by:'channel',sort:'revenue',
        measures:['marketing_spend','leads','completed_jobs','new_customers','revenue','cost_per_lead','cost_per_booked_job','acquisition_cost','revenue_per_marketing_dollar'],
        labels:{marketing_spend:'Spend',completed_jobs:'Jobs',revenue:'Revenue',cost_per_booked_job:'Cost per job',acquisition_cost:'Cost per new customer',revenue_per_marketing_dollar:'Revenue per $1 spent'}},
      {id:'months',type:'monthly',measures:['calls','marketing_share_of_revenue','cost_per_booked_job','new_customers','acquisition_cost']},
      {id:'about',type:'notes',measures:['calls','marketing_share_of_revenue','cost_per_booked_job','new_customers','acquisition_cost']}]},

  {id:'booking',name:'Booking & sales',star:1,question:'Is that demand being booked and sold?',
    desc:'The office answers and books; comfort advisors sell replacements. Most lost revenue leaks at these hand-offs.',filters:['trade','unit','channel'],
    blocks:[
      {id:'tiles',type:'tiles',measures:['missed_call_rate','booked_call_rate','booked_calls','uncontacted_lead_share','close_rate','average_replacement_sale']},
      {id:'booked',type:'breakdown',width:'half',measure:'booked_call_rate',by:'channel',detail:['booked_calls','answered_calls'],at_least_of:'answered_calls',at_least:20,
        note:'Answered calls that were booked. Channels with fewer than 20 answered calls are left out.'},
      {id:'missed',type:'breakdown',width:'half',measure:'missed_call_rate',by:'channel',detail:['missed_calls','calls'],at_least_of:'calls',at_least:20,
        note:'Calls nobody answered. A missed call from a paid channel is money already spent.'},
      {id:'never_called',type:'breakdown',width:'half',measure:'uncontacted_lead_share',by:'channel',detail:['uncontacted_leads','purchased_leads'],
        note:'Purchased leads nobody called back.'},
      {id:'estimates_waiting',type:'query',width:'half',title:'Replacement estimates waiting for a decision',draw:'bars',label:'age',value:'value',unit:'money',detail:['estimates'],
        note:'Open at the end of the selected period, by how long ago they were presented.',reads:['servicetitan.estimates'],
        sql:"select  case when :to - createdOn <= 14 then 'Under 2 weeks'\n             when :to - createdOn <= 30 then '2 to 4 weeks'\n             when :to - createdOn <= 60 then '1 to 2 months'\n             else 'Over 2 months' end   as age,\n        count(*)                        as estimates,\n        sum(subtotal)                   as value\nfrom    servicetitan.estimates\nwhere   createdOn <= :to\n  and   (decidedOn is null or decidedOn > :to)\ngroup by 1"},
      {id:'months',type:'monthly',measures:['missed_call_rate','booked_call_rate','booked_calls','uncontacted_lead_share','close_rate','average_replacement_sale']},
      {id:'about',type:'notes',measures:['missed_call_rate','booked_call_rate','booked_calls','uncontacted_lead_share','close_rate','average_replacement_sale']}]},

  {id:'work',name:'The work',star:1,question:'Is the work getting done, and done well?',
    desc:'Technicians fix, maintain and replace. Four kinds of work share one customer base.',filters:['trade','unit','channel'],
    blocks:[
      {id:'kinds',type:'breakdown',title:'Revenue by kind of work',measure:'revenue',by:'work_kind',sort:'order',detail:['completed_jobs'],over_time:'yes',
        note:'Service is the daily cash engine, maintenance fills slow seasons and finds replacements, replacement is few jobs with large tickets, commercial is steadier work on payment terms.'},
      {id:'tiles',type:'tiles',measures:['completed_jobs','average_service_ticket','callback_rate']},
      {id:'revenue',type:'trend',measures:['revenue'],period:'selected',compare:'yes',note:'Comparison dashed. One axis: both are dollars.'},
      {id:'job_types',type:'breakdown',measure:'revenue',by:'job_type',top:14,detail:['completed_jobs','average_ticket'],
        note:'The selected period. Job types renamed in the price book appear as separate rows.'},
      {id:'months',type:'monthly',measures:['completed_jobs','average_service_ticket','callback_rate']},
      {id:'about',type:'notes',measures:['completed_jobs','average_service_ticket','callback_rate']}]},

  {id:'cash',name:'Cash',star:1,question:'Is the work turning into cash?',
    desc:'Invoices raised, money collected, and how long customers and suppliers take to pay.',filters:['trade','unit','channel'],
    blocks:[
      {id:'tiles',type:'tiles',measures:['revenue','collection_rate','collected','days_sales_outstanding']},
      {id:'cycle',type:'tiles',title:'The cash cycle at the last month end',measures:['open_receivables','open_payables','days_payable_outstanding','cash_conversion_cycle'],
        note:'A negative cycle means customers pay before suppliers are paid. There is no inventory term: no stock ledger is delivered.'},
      {id:'receivables_by_age',type:'query',width:'half',title:'Receivables by age',draw:'bars',label:'age',value:'open',unit:'money',
        note:'As at the last day of data. Buckets count days since the invoice date.',reads:['servicetitan.invoices','servicetitan.payment_applications'],
        sql:"select  case when current_date - i.invoiceDate <= 30 then 'Current (0-30 days)'\n             when current_date - i.invoiceDate <= 60 then '31-60 days'\n             when current_date - i.invoiceDate <= 90 then '61-90 days'\n             else '90+ days' end                    as age,\n        sum(i.total - coalesce(p.applied, 0))       as open\nfrom    servicetitan.invoices i\nleft join (select invoiceId, sum(amount) as applied\n           from servicetitan.payment_applications group by 1) p on p.invoiceId = i.id\nwhere   i.total > coalesce(p.applied, 0)\ngroup by 1"},
      {id:'receivables_by_customer_type',type:'query',width:'half',title:'Receivables by customer type',draw:'bars',label:'customer_type',value:'open',unit:'money',detail:['share_of_open','share_of_revenue'],
        note:'The same balance, by who owes it rather than how old it is.',reads:['servicetitan.invoices','servicetitan.payment_applications','servicetitan.customers'],
        sql:"select  c.type                                               as customer_type,\n        sum(i.total - coalesce(p.applied, 0))                as open,\n        sum(i.total - coalesce(p.applied, 0)) / sum(sum(i.total - coalesce(p.applied, 0))) over ()  as share_of_open,\n        sum(i.total) / sum(sum(i.total)) over ()             as share_of_revenue\nfrom    servicetitan.invoices i\njoin    servicetitan.customers c on c.id = i.\"customer.id\"\nleft join (select invoiceId, sum(amount) as applied\n           from servicetitan.payment_applications group by 1) p on p.invoiceId = i.id\ngroup by 1"},
      {id:'days',type:'trend',title:'Collection and payment days, every month',measures:['days_sales_outstanding','days_payable_outstanding'],period:'all',skip_first:3,
        note:'Both are days over the trailing 90, so they share an axis. The first three months are left out: the 90-day window is not full yet.'},
      {id:'in_out',type:'trend',title:'Invoiced against collected',measures:['invoiced','collected'],period:'selected',note:'Whole months in the selected period. The gap is the change in receivables.'},
      {id:'months',type:'monthly',measures:['revenue','collection_rate','collected','days_sales_outstanding']},
      {id:'about',type:'notes',measures:['revenue','collection_rate','collected','days_sales_outstanding']}]},

  {id:'profit',name:'Profit',star:1,question:'What is left once the work is paid for?',
    desc:'Gross margin pays for the office, vans and owner; net margin is what funds growth.',filters:['trade','unit','channel'],
    blocks:[
      {id:'tiles',type:'tiles',measures:['gross_margin','overhead_share','net_margin','net_profit']},
      {id:'statement',type:'statement',title:'Profit and loss',measures:['qb_revenue','cost_of_goods_sold','gross_profit','operating_expenses','net_profit'],
        labels:{qb_revenue:'Revenue',cost_of_goods_sold:'Cost of sales',operating_expenses:'Overhead',net_profit:'Net'},
        note:'From the ledger, so field labour sits in cost of sales and all overhead is included.'},
      {id:'margins',type:'trend',width:'half',title:'Margin, every month',measures:['gross_margin','net_margin'],period:'all',note:'Both are percentages, so they share an axis.'},
      {id:'money',type:'trend',width:'half',title:'Revenue and costs, every month',measures:['qb_revenue','cost_of_goods_sold','operating_expenses'],period:'all',
        labels:{qb_revenue:'Revenue',cost_of_goods_sold:'Cost of sales',operating_expenses:'Overhead'},note:'All three in dollars on one axis.'},
      {id:'job_margin',type:'breakdown',measure:'job_margin',by:'line',sort:'order',detail:['revenue'],
        note:'From the field system’s price-book costs, which carry materials but not labour, so it reads well above the ledger figure.'},
      {id:'months',type:'monthly',measures:['gross_margin','overhead_share','net_margin','net_profit']},
      {id:'about',type:'notes',measures:['gross_margin','overhead_share','net_margin','net_profit']}]},

  {id:'customers',name:'Customers',star:1,question:'Are customers staying and coming back?',
    desc:'Agreements, repeat work and replacement leads found on visits. This loop brings work back without new marketing.',filters:['trade','unit','channel'],
    blocks:[
      {id:'tiles',type:'tiles',measures:['active_memberships','agreement_attach_rate','renewal_rate','tech_lead_rate','returning_revenue_share']},
      {id:'active',type:'trend',title:'Active agreements, every month',measures:['active_memberships'],period:'all',note:'A level, read at each month end: it is never added up.'},
      {id:'renewal_by_cohort',type:'query',width:'third',title:'Renewal rate by the month the agreement was sold',draw:'bars',label:'sold_in',value:'renewal_rate',unit:'pct',detail:['came_due','renewed'],
        note:'Months with at least 8 agreements that have come due.',reads:['servicetitan.membership_status_changes'],
        sql:"select  date_trunc('month', s.soldOn)                      as sold_in,\n        count(*)                                           as came_due,\n        count(*) filter (where e.eventType = 'Renewed')    as renewed,\n        count(*) filter (where e.eventType = 'Renewed') * 1.0 / count(*)  as renewal_rate\nfrom    servicetitan.membership_status_changes e\njoin    membership s on s.id = e.membershipId\nwhere   e.toStatus = 'Expired'\ngroup by 1\nhaving  count(*) >= 8"},
      {id:'new_returning',type:'statement',width:'third',title:'New against returning customers',measures:['first_job_revenue','returning_revenue'],
        labels:{first_job_revenue:'First-ever job',returning_revenue:'Returning customers'},note:'Revenue by whether the household had been invoiced before.'},
      {id:'ticket_by_agreement_sale',type:'query',width:'third',title:'Ticket on visits that sold an agreement',draw:'bars',label:'visit',value:'average_ticket',unit:'money',detail:['jobs'],
        note:'Revenue per job in the selected period.',reads:['invoice_line'],
        sql:"select  case when bool_or(sku = 'MEM-AGR') then 'Sold an agreement' else 'Did not' end  as visit,\n        count(distinct job_id)                  as jobs,\n        sum(revenue) / count(distinct job_id)   as average_ticket\nfrom   (select job_id, sku, revenue,\n               bool_or(sku = 'MEM-AGR') over (partition by job_id) as sold\n        from   invoice_line where date between :from and :to) l\ngroup by sold"},
      {id:'revenue_per_new_customer',type:'query',title:'Revenue per new customer, by months since the first job',draw:'line',x:'months_since_first_job',series:['revenue_per_customer'],unit:'money',
        note:'What customers have actually been billed, added up from their first job, averaged over every monthly cohort at least a year old. Observed, not projected.',reads:['invoice_line','customer'],
        sql:"select  months_between(l.date, c.first_seen)                  as months_since_first_job,\n        avg(sum(l.revenue)) over (order by 1) / count(distinct c.customer_key)  as revenue_per_customer\nfrom    customer c\njoin    invoice_line l on l.customer_key = c.customer_key\nwhere   c.first_seen <= current_date - interval '12 months'\ngroup by 1\norder by 1"},
      {id:'months',type:'monthly',measures:['active_memberships','agreement_attach_rate','renewal_rate','tech_lead_rate','returning_revenue_share']},
      {id:'about',type:'notes',measures:['active_memberships','agreement_attach_rate','renewal_rate','tech_lead_rate','returning_revenue_share']}]},

  {id:'team',name:'Team',star:1,question:'Is there enough of the team, and is the work landing well?',
    desc:'Technicians are the scarcest resource in the trade. Their output sets the ceiling on everything upstream.',filters:['trade','unit','channel'],
    blocks:[
      {id:'tiles',type:'tiles',measures:['technicians_working','revenue_per_technician','jobs_per_technician_day']},
      {id:'technicians',type:'table',title:'Every technician',by:'technician',sort:'revenue',spread:'average_ticket',at_least_of:'jobs_with_technician',at_least:8,
        measures:['jobs_with_technician','jobs_per_technician_day','revenue','average_ticket','callback_rate','agreement_attach_rate','tech_lead_rate'],
        labels:{jobs_with_technician:'Jobs',jobs_per_technician_day:'Jobs a day',revenue:'Revenue',average_ticket:'Revenue per job',callback_rate:'Callbacks',agreement_attach_rate:'Agreements',tech_lead_rate:'Leads set'},
        note:'Technicians with at least 8 jobs in the period. Callbacks are credited to the job that failed; agreements and leads are shares of service and maintenance visits.'},
      {id:'ticket_by_tenure',type:'query',title:'Revenue per job by time since hire',draw:'line',x:'since_hire',series:['revenue_per_job'],unit:'money',detail:['jobs'],
        note:'Jobs in the selected period, by how long the technician had been here on the day of the job.',reads:['job','invoice_line','technician'],
        sql:"select  case when j.date - t.hired_on < 28  then '0-4 wk'\n             when j.date - t.hired_on < 56  then '4-8 wk'\n             when j.date - t.hired_on < 112 then '8-16 wk'\n             when j.date - t.hired_on < 364 then '16-52 wk'\n             else '1 yr+' end              as since_hire,\n        count(distinct j.job_id)           as jobs,\n        sum(l.revenue) / count(distinct j.job_id)  as revenue_per_job\nfrom    job j\njoin    technician t on t.name = j.lead_technician\njoin    invoice_line l on l.job_id = j.job_id\nwhere   j.date between :from and :to\ngroup by 1"},
      {id:'months',type:'monthly',measures:['technicians_working','revenue_per_technician','jobs_per_technician_day']},
      {id:'about',type:'notes',measures:['technicians_working','revenue_per_technician','jobs_per_technician_day']}]},

  {id:'health',name:'Data health',star:1,question:'How far can these numbers be trusted?',
    desc:'Records that do not fit the pattern, and the places where the systems disagree.',filters:['trade','unit'],
    blocks:[
      {id:'tiles',type:'tiles',measures:['books_variance','jobs_without_technician','unattributed_job_share']},
      {id:'ledger',type:'trend',title:'Field system against the ledger, every month',measures:['revenue','qb_revenue'],period:'all',
        note:'Sales tax, deferred agreement revenue and refunds account for most of the gap.'},
      {id:'jobs_never_invoiced',type:'query',title:'Completed but never invoiced',draw:'table',limit:12,note:'Warranty work and unsold estimate visits are excluded: those are uninvoiced by design.',
        reads:['servicetitan.jobs','servicetitan.invoices'],
        sql:"select  j.jobNumber as job, j.completedOn as scheduled, j.businessUnit as unit, j.jobType as type\nfrom    servicetitan.jobs j\nleft join servicetitan.invoices i on i.\"job.id\" = j.id\nwhere   j.jobStatus = 'Completed' and i.id is null\n  and   j.jobType not in (select name from servicetitan.job_types where noCharge)\norder by 2 desc"},
      {id:'invoices_without_technician',type:'query',title:'Invoices with no technician on any line',draw:'table',limit:12,sum:'amount',note:'Revenue by technician leaves these out. Agreement-only invoices are excluded.',
        reads:['servicetitan.invoices','servicetitan.invoice_items'],
        sql:"select  i.referenceNumber as invoice, i.invoiceDate as date, i.total as amount\nfrom    servicetitan.invoices i\nwhere   not exists (select 1 from servicetitan.invoice_items x\n                    where x.invoiceId = i.id and x.technicianId is not null)\n  and   exists     (select 1 from servicetitan.invoice_items x\n                    where x.invoiceId = i.id and x.skuCode <> 'MEM-AGR')\norder by 2 desc"},
      {id:'payroll_not_in_technicians',type:'query',width:'half',title:'In payroll, not in the technician list',draw:'table',limit:12,note:'A join on names leaves these people out, and their labour cost with them.',
        reads:['quickbooks.payroll','servicetitan.technicians'],
        sql:"select  p.Employee as name\nfrom    quickbooks.payroll p\nleft join servicetitan.technicians t on lower(t.name) = lower(p.Employee)\nwhere   t.id is null\ngroup by 1"},
      {id:'job_types_first_seen',type:'query',width:'half',title:'Job types first seen in the last year',draw:'table',limit:12,note:'A new type more often means the price book was edited than that new work appeared.',
        reads:['servicetitan.jobs'],
        sql:"select  jobType as type, min(date_trunc('month', completedOn)) as first_seen\nfrom    servicetitan.jobs\ngroup by 1\nhaving  min(completedOn) > current_date - interval '12 months'"},
      {id:'payroll_name_differences',type:'query',width:'half',title:'Names that differ between systems',draw:'table',limit:12,note:'The same person spelled differently in payroll and the field system.',
        reads:['quickbooks.payroll','servicetitan.technicians'],
        sql:"select  p.Employee as name\nfrom    quickbooks.payroll p\njoin    servicetitan.technicians t\n  on    similarity(t.name, p.Employee) > 0.8 and t.name <> p.Employee\ngroup by 1"},
      {id:'duplicate_customers',type:'query',width:'half',title:'Likely duplicate customers',draw:'table',limit:0,note:'Matched on name and street, not on name alone.',
        reads:['servicetitan.customers','servicetitan.locations'],
        sql:"select  lower(c.name) as name, lower(l.street) as street, count(*) as records\nfrom    servicetitan.customers c\njoin    servicetitan.locations l on l.customerId = c.id\ngroup by 1, 2\nhaving  count(*) > 1"},
      {id:'equipment_completeness',type:'query',title:'Equipment fields that are filled in',draw:'bars',label:'field',value:'filled',unit:'pct',note:'Share of equipment records where the field has a value.',
        reads:['servicetitan.equipment'],
        sql:"select  f.field, count(e.value) * 1.0 / count(*) as filled\nfrom    servicetitan.equipment\ncross join lateral unpivot_fields(manufacturer, model, serialNumber, installedOn, manufacturerWarrantyEnd, cost) f\ngroup by 1"}]},

  // made here, not shipped by the pack, and not marked as key: it is reached from the list of dashboards
  {id:'paid_channels',name:'Paid channels',local:1,question:'Which paid channels earn their spend?',filters:['channel','trade'],
    changes:[{at:'2026-10-14T11:20',by:SUPPORT,what:'created'},{at:'2026-11-18T15:07',by:SUPPORT,what:'added block disputes (tiles)'}],
    blocks:[
      {id:'tiles',type:'tiles',measures:['marketing_spend','leads','cost_per_lead','cost_per_booked_job','revenue_per_marketing_dollar']},
      {id:'disputes',type:'tiles',title:'Local Services disputes',measures:['disputed_leads','dispute_approval_rate']},
      {id:'spend',type:'trend',measures:['marketing_spend'],period:'selected',compare:'yes'},
      {id:'return',type:'breakdown',width:'half',measure:'revenue_per_marketing_dollar',by:'channel',detail:['revenue','marketing_spend']},
      {id:'margin',type:'breakdown',width:'half',measure:'gross_margin',by:'channel',note:'Added to see which channels bring the better-margin work.'}]}]};

/* ---------------- what the shipped queries return, computed from the snapshot ---------------- */
const moLab=mk=>{const d=new Date(mk+'-01T00:00:00');return MONN[d.getMonth()]+" '"+String(d.getFullYear()).slice(2);};
const dayLab=i=>{const d=dayOf(i);return MONN[d.getMonth()]+' '+d.getDate()+', '+d.getFullYear();};
const QPROTO={
  estimates_waiting(ctx){const E=D.est,end=ctx.r[1],v=[0,0,0,0],n=[0,0,0,0];
    for(let i=0;i<E.d.length;i++){if(E.d[i]>end||!(E.dec[i]<0||E.dec[i]>end))continue;const age=end-E.d[i],k=age<=14?0:age<=30?1:age<=60?2:3;v[k]+=E.a[i];n[k]++;}
    return{cols:[{n:'age'},{n:'estimates',u:'count'},{n:'value',u:'money'}],rows:['Under 2 weeks','2 to 4 weeks','1 to 2 months','Over 2 months'].map((k,i)=>[k,n[i],v[i]])};},
  receivables_by_age(){return{cols:[{n:'age'},{n:'open',u:'money'}],rows:D.ar.aging.map(b=>[b.k==='current'?'Current (0-30 days)':b.k+' days',b.v])};},
  receivables_by_customer_type(){const t=D.ar.segment.reduce((a,s)=>a+s.v,0)||1;
    return{cols:[{n:'customer_type'},{n:'open',u:'money'},{n:'share_of_open',u:'pct'},{n:'share_of_revenue',u:'pct'}],rows:D.ar.segment.map(s=>[s.k,s.v,s.v/t,s.revshare/100])};},
  renewal_by_cohort(){const M=D.memb,coh=new Map();
    for(let i=0;i<M.d.length;i++){if(M.s[i]!==1||M.c[i]<0)continue;const d=dayOf(M.c[i]),k=d.getFullYear()+'-'+p2(d.getMonth()+1);
      let o=coh.get(k);if(!o)coh.set(k,o=[0,0]);o[0]++;if(M.e[i]===1)o[1]++;}
    return{cols:[{n:'sold_in'},{n:'came_due',u:'count'},{n:'renewed',u:'count'},{n:'renewal_rate',u:'pct'}],rows:[...coh.entries()].filter(([,v])=>v[0]>=8).sort().map(([k,v])=>[moLab(k),v[0],v[1],v[1]/v[0]])};},
  ticket_by_agreement_sale(ctx){const J=D.jobs,[a,b]=ctx.r,o=[[0,0],[0,0]];
    for(let i=0;i<J.d.length;i++){const d=J.d[i];if(d<a||d>b)continue;const k=J.m[i]?0:1;o[k][0]++;o[k][1]+=J.r[i];}
    return{cols:[{n:'visit'},{n:'jobs',u:'count'},{n:'average_ticket',u:'money'}],rows:['Sold an agreement','Did not'].map((k,i)=>[k,o[i][0],o[i][0]?o[i][1]/o[i][0]:0])};},
  revenue_per_new_customer(){const cs=D.cohorts.filter(c=>c.age>=12),n=Math.min(36,Math.max(...cs.map(c=>c.curve.length))),rows=[];
    for(let m=0;m<n;m++){const v=cs.filter(c=>c.curve.length>m).map(c=>c.curve[m]);if(v.length<3)break;rows.push([m+' mo',v.reduce((x,y)=>x+y,0)/v.length]);}
    return{cols:[{n:'months_since_first_job'},{n:'revenue_per_customer',u:'money'}],rows};},
  ticket_by_tenure(ctx){const J=D.jobs,[a,b]=ctx.r,B=[[0,4,'0-4 wk'],[4,8,'4-8 wk'],[8,16,'8-16 wk'],[16,52,'16-52 wk'],[52,1e9,'1 yr+']],o=B.map(()=>[0,0]);
    for(let i=0;i<J.d.length;i++){const d=J.d[i];if(d<a||d>b)continue;const k=J.k[i];if(k<0)continue;const wk=(d-(D.dims.tech[k]?D.dims.tech[k].hire:0))/7,x=B.findIndex(q=>wk>=q[0]&&wk<q[1]);
      if(x<0)continue;o[x][0]++;o[x][1]+=J.r[i];}
    return{cols:[{n:'since_hire'},{n:'jobs',u:'count'},{n:'revenue_per_job',u:'money'}],rows:B.map((q,i)=>[q[2],o[i][0],o[i][0]?o[i][1]/o[i][0]:null])};},
  jobs_never_invoiced(){const o=D.odd.uninvoiced;return{cols:[{n:'job'},{n:'scheduled'},{n:'unit'},{n:'type'}],rows:o.rows.map(x=>[x.job,dayLab(x.d),x.bu,x.type]),n:o.n};},
  invoices_without_technician(){const o=D.odd.notech;return{cols:[{n:'invoice'},{n:'date'},{n:'amount',u:'money'}],rows:o.rows.map(x=>[x.inv,dayLab(x.d),x.amt]),n:o.n,sums:{amount:o.value}};},
  payroll_not_in_technicians(){const o=D.odd.payroll_unmatched;return{cols:[{n:'name'}],rows:o.rows.map(x=>[x.name]),n:o.n};},
  job_types_first_seen(){const o=D.odd.new_job_types;return{cols:[{n:'type'},{n:'first_seen'}],rows:o.rows.map(x=>[x.type,moLab(x.first)]),n:o.n};},
  payroll_name_differences(){const o=D.odd.payroll_namediff;return{cols:[{n:'name'}],rows:o.rows.map(x=>[x.name]),n:o.n};},
  duplicate_customers(){const o=D.odd.duplicate_customers;return{cols:[{n:'name'},{n:'street'},{n:'records',u:'count'}],rows:[],n:o.n};},
  equipment_completeness(){return{cols:[{n:'field'},{n:'filled',u:'pct'}],rows:D.completeness.map(c=>[c.field,c.pct/100])};}};

/* ---------------- the kinds of block ----------------
   f: the fields a block of this kind declares. [key, kind, label, options]
   kinds: m one measure, ms a list of measures, dim one dimension, dims several, dash a dashboard, txt, num, pick, sql, objs, rows.
   A dim field names (of) the measure fields it splits, so the check below knows which measures must have that dimension. */
const YESNO=[['','No'],['yes','Yes']];
const AT_LEAST=[['at_least_of','m','Leave out slices where',{opt:1}],['at_least','num','is under',{opt:1}]];
const BT={
  headline:{name:'Headline',what:'One sentence: how a measure moved against the comparison, and a second measure beside it.',bare:1,
    f:[['measure','m','Measure'],['also','m','And beside it',{opt:1}]]},
  hero:{name:'Big number',what:'One measure, large, with its last twelve whole months.',bare:1,f:[['measure','m','Measure']]},
  share:{name:'Parts of a whole',what:'What each $100 of one measure goes to: the parts, and what is left over.',bare:1,
    f:[['whole','m','The whole'],['parts','ms','The parts'],['rest','txt','What is left is called',{opt:1}]]},
  scorecard:{name:'Scorecard',what:'One row for each part: how much goes through it, how well it is done, and what else to watch.',bare:1,
    f:[['first_column','txt','Heading of the first column',{opt:1}],['rows','rows','Rows',{of:[['section','txt','Heading above this row',{opt:1}],['dashboard','dash','Opens',{opt:1}],
      ['label','txt','Row name, when it opens nothing',{opt:1}],['much','m','How much'],['well','m','How well'],['also','ms','Also',{opt:1}],
      ['mix','m','Mix of',{opt:1}],['mix_by','dim','split by',{opt:1,of:['mix']}]]}]]},
  strip:{name:'Strip',what:'A few measures on one line, with a link to the dashboard that has more.',bare:1,part:1,f:[['measures','ms','Measures'],['dashboard','dash','Opens',{opt:1}]]},
  tiles:{name:'Tiles',what:'One tile for each measure: the number, its change, and the published range where the pack ships one.',bare:1,part:1,f:[['measures','ms','Measures']]},
  breakdown:{name:'Breakdown',what:'One measure split by one dimension, as bars.',
    f:[['measure','m','Measure'],['by','dim','Split by',{of:['measure','detail','at_least_of']}],['sort','pick','Order',{opts:[['','Largest first'],['smallest','Smallest first'],['order','The dimension’s own order']],opt:1}],
      ['top','num','Show at most',{opt:1}],['detail','ms','Also shown on hover',{opt:1}],...AT_LEAST,['over_time','pick','Add every month as lines',{opts:YESNO,opt:1}]]},
  table:{name:'Table',what:'Several measures side by side, one row for each value of a dimension.',part:1,
    f:[['by','dim','One row for each',{of:['measures','at_least_of']}],['measures','ms','Columns'],['sort','m','Sorted by',{opt:1}],['spread','m','Shown against the others',{opt:1}],
      ['top','num','Show at most',{opt:1}],...AT_LEAST]},
  trend:{name:'Trend',what:'Measures over time on one axis: the selected period, or every whole month there is.',
    f:[['measures','ms','Measures'],['period','pick','Covers',{opts:[['selected','The selected period'],['all','Every whole month']]}],
      ['compare','pick','Draw the comparison',{opts:YESNO,opt:1}],['skip_first','num','Leave out the first months',{opt:1}]],
    check(b,E){const u=new Set((b.measures||[]).map(i=>MX.by[i]).filter(Boolean).map(m=>m.unit));
      if(u.size>1)E.push({kind:'unit',text:'One axis: every measure on a trend has to be in the same unit. These are in '+[...u].map(x=>UNIT[x].toLowerCase()).join(' and ')+'.'});}},
  monthly:{name:'Month by month',what:'One small chart for each measure, over every whole month, with the typical published range dashed.',part:1,f:[['measures','ms','Measures']]},
  statement:{name:'Statement',what:'Measures as the lines of a statement, each with its bar.',part:1,f:[['measures','ms','Lines']],
    check(b,E){const u=new Set((b.measures||[]).map(i=>MX.by[i]).filter(Boolean).map(m=>m.unit));if(u.size>1)E.push({kind:'unit',text:'The lines of a statement share one scale, so they have to be in the same unit.'});}},
  movers:{name:'Movers',what:'The slices of a measure that moved far more, or far less, than the measure as a whole.',
    f:[['measure','m','Measure'],['count','m','Counted by',{opt:1}],['across','dims','Look across',{of:['measure','count']}],['apart','num','Points apart from the whole, at least'],
      ['at_least','num','Both periods at least',{opt:1}],['top','num','Show at most',{opt:1}]]},
  notes:{name:'About the measures',what:'The text the pack ships with each measure: what it is, why it matters, what moves it.',part:1,f:[['measures','ms','Measures']]},
  query:{name:'Query',what:'SQL, for a chart that measures split by a dimension cannot say. Held as configuration, checked against the last build when saved.',
    f:[['sql','sql','SQL'],['reads','objs','Reads'],['draw','pick','Drawn as',{opts:[['bars','Bars'],['line','A line'],['table','A table']]}],
      ['label','txt','Bars: the column with the names',{opt:1}],['value','txt','Bars: the column with the values',{opt:1}],['x','txt','Line: the column along the bottom',{opt:1}],
      ['series','list','Line: the columns drawn',{opt:1}],['unit','pick','Unit of the values',{opts:[['','Count'],['money','Money'],['pct','Percentage'],['num','Number'],['days','Days']],opt:1}],
      ['detail','list','Columns shown on hover',{opt:1}],['limit','num','Table: rows shown',{opt:1}],['sum','txt','Table: column added up',{opt:1}]],
    check(b,E){(b.reads||[]).forEach(i=>{if(!srcObj(i))E.push({kind:'no_object',text:'Nothing called '+i+' is set up here.'});});
      if(b.draw==='bars'&&!(b.label&&b.value))E.push({kind:'missing',text:'Bars need the column with the names and the column with the values.'});
      if(b.draw==='line'&&!(b.x&&b.series&&b.series.length))E.push({kind:'missing',text:'A line needs the column along the bottom and at least one column to draw.'});}}};
const WIDTH={full:'Full width',two_thirds:'Two thirds',half:'Half',third:'A third'};
const COMMON=[['title','txt','Title',{opt:1}],['note','txt','Caption',{opt:1}],['width','pick','Width',{opts:Object.entries(WIDTH),opt:1}]];
const SKIP=['id','type','refs','errs'];
const SERIES=['var(--s1)','var(--s3)','var(--s2)','var(--s4)','var(--s6)','var(--s5)'];
const KINDLAB={measured:'Measured study',vendor:'Vendor or secondary figure',mixed:'Measured and vendor figures',none:'No benchmark'};

/* ---------------- what a block refers to, and whether it can be drawn ---------------- */
function refs(b){const T=BT[b.type],o={ms:[],dims:[],dash:[],pairs:[],missing:[]};if(!T)return o;
  const walk=(F,x)=>F.forEach(([k,kind,l,opt={}])=>{const v=x[k],none=v==null||v===''||(Array.isArray(v)&&!v.length);
    if(none){if(!opt.opt)o.missing.push(l);return;}
    if(kind==='m')o.ms.push(v);else if(kind==='ms')o.ms.push(...v);
    else if(kind==='dim'||kind==='dims'){const ds=[].concat(v);o.dims.push(...ds);
      [].concat(opt.of||[]).forEach(f=>[].concat(x[f]||[]).forEach(mid=>ds.forEach(dd=>o.pairs.push([mid,dd]))));}
    else if(kind==='dash')o.dash.push(v);
    else if(kind==='rows')v.forEach(r=>walk(opt.of,r));});
  walk(T.f,b);o.ms=[...new Set(o.ms)];o.dims=[...new Set(o.dims)];o.dash=[...new Set(o.dash)];return o;}
function checkBlock(b){const E=[],T=BT[b.type];
  if(!T){E.push({kind:'type',text:'There is no kind of block called '+b.type+'.'});return E;}
  const R=refs(b);
  R.missing.forEach(l=>E.push({kind:'missing',text:'Not filled in: '+l.toLowerCase()+'.'}));
  R.ms.forEach(id=>{const m=MX.by[id];
    if(!m)E.push({kind:'unknown_measure',text:'There is no measure called '+id+'.'});
    else if(!m.ok)E.push({kind:'measure',text:m.name+' cannot be calculated.',m});
    else if(!m.live)E.push({kind:'measure',text:m.name+': '+m.proto,m});});
  R.dims.forEach(id=>{if(!MX.dim[id])E.push({kind:'unknown_dimension',text:'There is no dimension called '+id+'.'});});
  const seen=new Set();
  R.pairs.forEach(([mid,dd])=>{const m=MX.by[mid],x=MX.dim[dd];if(m&&x&&m.ok&&!m.dims.includes(dd)&&!seen.has(mid+dd)){seen.add(mid+dd);E.push({kind:'split',text:m.name+' cannot be split by '+x.name+'.',m});}});
  R.dash.forEach(id=>{if(!DX.by[id])E.push({kind:'unknown_dashboard',text:'There is no dashboard called '+id+'.'});});
  if(T.check)T.check(b,E);
  return E;}
/* a block that lists measures still draws the ones that work; the rest are named under it */
function drawable(b){const T=BT[b.type];if(!b.errs.length)return b;
  if(!T||!T.part||!b.errs.every(e=>e.kind==='measure'))return null;
  const dead=new Set(b.errs.map(e=>e.m.id)),left=b.measures.filter(i=>!dead.has(i));
  if(!left.length||dead.has(b.sort)||dead.has(b.at_least_of))return null;
  return Object.assign({},b,{measures:left,spread:dead.has(b.spread)?null:b.spread});}
const btitle=b=>{const m=i=>MX.by[i]?MX.by[i].name:i,d=i=>MX.dim[i]?MX.dim[i].name.toLowerCase():i;
  return b.title||(b.type==='breakdown'?m(b.measure)+', by '+d(b.by):b.type==='table'?'By '+d(b.by):b.type==='hero'?m(b.measure):
    b.type==='trend'?(b.measures||[]).map(m).join(' and ')+(b.period==='all'?', every month':''):b.type==='share'?'Where each $100 of '+m(b.whole).toLowerCase()+' goes':
    b.type==='movers'?'Moved far more than '+m(b.measure).toLowerCase()+' as a whole':BT[b.type]?BT[b.type].name:b.type);};

/* ---------------- preparation ---------------- */
const DX={list:[],by:{}};
const mkDash=c=>Object.assign({},c,{kind:'dashboard',route:'dashboard-'+slug(c.id),star:!!c.star,surface:c.surface||'cards',cfg:{pack:c.local?null:PACK,changes:(c.changes||[]).slice()},issues:[],
  filters:(c.filters||[]).slice(),blocks:JSON.parse(JSON.stringify(c.blocks||[]))});
function prepDashboards(){
  MX.list.forEach(m=>{const k=m.about,s=m.unit==='pct'?100:1;m.bands=k&&k.ref.bands?k.ref.bands.map(b=>Object.assign({},b,{lo:b.lo==null?null:b.lo/s,hi:b.hi==null?null:b.hi/s})):[];});
  DX.list=DCFG.dashboards.map(mkDash);linkDash();}
/* what each dashboard reads and what reads it: all of it from the blocks, none of it listed by hand */
function linkDash(){DX.by={};DX.list.forEach(d=>DX.by[d.id]=d);
  DX.list.forEach(d=>{d.blocks.forEach(b=>b.refs=refs(b));
    d.measures=[...new Set(d.blocks.flatMap(b=>b.refs.ms))].map(i=>MX.by[i]).filter(Boolean);
    d.dims=[...new Set([...d.filters,...d.blocks.flatMap(b=>b.refs.dims)])].map(i=>MX.dim[i]).filter(Boolean);
    d.links=[...new Set(d.blocks.flatMap(b=>b.refs.dash))].map(i=>DX.by[i]).filter(Boolean);});
  DX.list.forEach(d=>d.linkedFrom=DX.list.filter(x=>x.links.includes(d)));
  MX.list.forEach(m=>m.dash=DX.list.filter(d=>d.measures.includes(m)));}
function dashState(d){d.issues=[];d.blocks.forEach(b=>b.errs=checkBlock(b));
  const bad=d.blocks.filter(b=>b.errs.length).length,nof=d.filters.filter(f=>!MX.dim[f]).length;
  if(bad)d.issues.push({c:d.star?'c':'w',t:plural(bad,'block')+' with a problem'});
  if(nof)d.issues.push({c:'w',t:plural(nof,'filter')+' on a dimension that does not exist'});
  const hard=d.measures.filter(m=>m.issues.some(i=>i.c==='w')).length,soft=d.measures.filter(m=>m.ok&&!m.issues.some(i=>i.c==='w')&&m.issues.length).length;
  if(hard)d.issues.push({c:'w',t:plural(hard,'measure')+' on overdue or stopped data'});
  if(soft)d.issues.push({c:'n',t:plural(soft,'measure')+' with open issues upstream'});
  d.thru=d.measures.map(m=>m.thru).filter(Boolean).sort()[0]||null;
  d.rank=rankOf(d);}
function prepDashState(){DX.list.forEach(dashState);}
/* after a change made here: everything derived is derived again */
function reDash(){linkDash();MX.list.forEach(m=>m.dashAll=[...new Set([...m.dash,...m.down.flatMap(x=>x.dash)])]);prepDashState();
  OX.all=[...DX.list,...OX.all.filter(o=>o.kind!=='dashboard')];Object.keys(OX.route).forEach(k=>{if(OX.route[k].kind==='dashboard')delete OX.route[k];});
  DX.list.forEach(d=>OX.route[d.route]=d);OX.findings=findings();dataRail(rail);dataBar();setScope(OS.scope||'review');}
const homeRoute=()=>{const d=DX.by[DCFG.home]||DX.list.find(x=>x.star);return d?d.route:'dashboards';};

/* ---------------- reading: the period, the comparison and the filters of the dashboard, applied to any measure ---------------- */
const DAYG=GI('day');
/* a measure that goes no finer than a month is read over the whole months in the period, or the last whole one ending in it */
function snapR(m,r){if(!r||r[1]<0)return r&&GI(m.grain)<=DAYG?r:null;
  if(GI(m.grain)<=DAYG)return r;
  const g=m.grain,lo=Math.max(r[0],CAL.lo+1);let a=bk(g,lo)===lo?lo:bEnd(g,bk(g,lo))+1,b=Math.min(r[1],bk(g,CAL.end)-1);
  if(b<0)return null;
  if(bEnd(g,bk(g,b))!==b)b=bk(g,b)-1;
  if(a>b)a=bk(g,b);
  return b<0?null:[a,b];}
const sameR=(a,b)=>a&&b&&a[0]===b[0]&&a[1]===b[1];
function dctx(d){const r=range(S.per),filt={};
  d.filters.forEach(f=>{if(MX.dim[f]&&S.filt[f]!=null)filt[f]=S.filt[f];});
  return{d,r,cr:cmpRange(r,S.cmp),filt,grain:S.grn==='auto'?autoGrain(r):S.grn,miss:{}};}
function rd(ctx,m,r){const rr=snapR(m,r);if(!rr)return null;
  for(const f in ctx.filt)if(!m.dims.includes(f))(ctx.miss[f]=ctx.miss[f]||new Set()).add(m);
  return mVal(m,rr,ctx.filt,true);}
function rdBy(ctx,m,r,dim){const rr=snapR(m,r);if(!rr)return new Map();
  for(const f in ctx.filt)if(!m.dims.includes(f))(ctx.miss[f]=ctx.miss[f]||new Set()).add(m);
  return mBy(m,rr,dim,ctx.filt,true);}
const allMonths=()=>[0,bk('month',CAL.end)-1];
function rdMonths(ctx,m,r){r=r||allMonths();const g=GI(m.grain)>GI('month')?m.grain:'month';
  for(const f in ctx.filt)if(!m.dims.includes(f))(ctx.miss[f]=ctx.miss[f]||new Set()).add(m);
  return mSeries(m,r,g,ctx.filt,true);}
function judge(m,now,was){if(now==null||was==null||!m.better)return'steady';
  const pct=m.unit==='pct',ch=pct?(now-was)*100:was?(now-was)/Math.abs(was)*100:0,th=pct?(Math.abs(was*100)<5?0.3:1):3;
  if(Math.abs(ch)<th)return'steady';
  return(ch>0)===(m.better==='higher')?'better':'worse';}
const lab=(b,m)=>b.labels&&b.labels[m.id]||m.short,labF=(b,m)=>b.labels&&b.labels[m.id]||m.name;
const cmpWord=()=>S.cmp==='year'?'last year':'prior period';
function item(ctx,m,label){const now=rd(ctx,m,ctx.r),was=ctx.cr?rd(ctx,m,ctx.cr):null,dl=mDelta(m,now,was);
  const x={m,now,was,label:label||m.short,val:mf(m,now),d:dl?dl.t:null,j:judge(m,now,was)};
  x.tip=()=>tipFor(ctx,x);x.tip.m=m;return x;}
function tipFor(ctx,x){const m=x.m,k=m.about,rr=snapR(m,ctx.r),miss=Object.keys(ctx.filt).filter(f=>!m.dims.includes(f)),dim='<div style="margin-top:5px;color:var(--ink-3)">';
  return`<div style="font-weight:650;margin-bottom:3px">${esc(m.name)}</div><div style="color:var(--ink-2);margin-bottom:5px">${esc(k?k.what:m.desc)}</div>
    <div class="r"><span>Now</span><b>${mf(m,x.now)}</b></div>`+
    (x.was!=null?`<div class="r"><span>${BASELAB[S.cmp]}</span><b>${mf(m,x.was)}</b></div>`:'')+
    (m.bands.length?dim+m.bands.map(b=>esc(b.lab)).join(' · ')+'</div>':'')+
    (rr&&!sameR(rr,ctx.r)?dim+'Goes no finer than a '+m.grain+': read over '+(bk('month',rr[0])===bk('month',rr[1])?fmtMon(rr[0]):fmtMon(rr[0])+' to '+fmtMon(rr[1]))+'</div>':'')+
    (miss.length?dim+'Not filtered by '+miss.map(f=>MX.dim[f].name.toLowerCase()).join(' or ')+': it has no such split</div>':'')+
    dim+'Click to open the measure</div>';}
function hover(el,tip){const m=tip.m;      // a number is a measure from the catalog, so it opens that measure
  if(m){el.classList.add('opens');el.setAttribute('role','link');el.tabIndex=0;
    const go=()=>{tipOff();openObj(m);};el.addEventListener('click',go);el.addEventListener('keydown',e=>{if(e.key==='Enter')go();});}
  el.addEventListener('pointerenter',e=>tipAt(e,tip()));el.addEventListener('pointermove',e=>tipAt(e,tip()));el.addEventListener('pointerleave',tipOff);}
const legend_=ss=>$('div',{class:'lg'},ss.filter(s=>s.n).map(s=>$('div',{html:`<i style="background:${s.c}"></i>${esc(s.n)}`})));
const openDash=d=>openObj(d,{tab:'view'});
const moreBtn=(d,short)=>$('button',{class:'more',type:'button','aria-label':'More in '+d.name,text:short?'More →':'More in '+d.name+' →',onclick:()=>openDash(d)});

/* ---------------- pieces the blocks are built from ---------------- */
function refBar(m,now,was){const bands=m.bands,pct=m.unit==='pct';
  if(!bands.length||now==null)return null;
  const pts=[now,was,...bands.flatMap(b=>[b.lo,b.hi])].filter(v=>v!=null);
  let lo=Math.min(...pts),hi=Math.max(...pts);const pad=(hi-lo)*.12||Math.abs(hi)*.1||1;
  lo=pct&&lo>=0?Math.max(0,lo-pad):lo-pad;hi+=pad;
  const X=v=>((v-lo)/(hi-lo)*100).toFixed(2)+'%',el=$('div',{class:'rb'});el.append($('div',{class:'tr'}));
  bands.forEach(b=>{const z=b.hi==null?hi:b.hi,w=Math.max((z-b.lo)/(hi-lo)*100,1.2);el.append($('div',{class:'bd '+b.k,style:`left:${X(b.lo)};width:${w.toFixed(2)}%`}));});
  if(was!=null)el.append($('div',{class:'was',style:`left:${X(was)}`}));
  el.append($('div',{class:'me',style:`left:${X(now)}`}));
  el.addEventListener('pointerenter',e=>tipAt(e,`<div class="r"><span>Now</span><b>${mf(m,now)}</b></div>`+(was!=null?`<div class="r"><span>${BASELAB[S.cmp]}</span><b>${mf(m,was)}</b></div>`:'')+
    bands.map(b=>`<div class="r"><span>${esc(b.lab)}</span><b></b></div>`).join('')));
  el.addEventListener('pointerleave',tipOff);return el;}
function kpiTile(b,ctx,m){const x=item(ctx,m,labF(b,m)),k=m.about,el=$('div',{class:'k1'});
  el.append($('div',{class:'kl'},[x.label,k?$('span',{text:k.review}):null]),$('div',{class:'kv',text:x.val}));
  const d=$('div',{class:'kd'});
  if(x.d)d.append($('span',{class:'dl '+x.j,text:x.d}),$('span',{class:'base',text:'vs '+cmpWord()}));
  else d.append($('span',{class:'base',text:ctx.cr?'no comparable figure':'no comparison selected'}));
  el.append(d);
  const rb=refBar(m,x.now,x.was);if(rb)el.append(rb);
  if(m.bands.length)el.append($('div',{class:'rf',text:m.bands.map(z=>z.lab).join(' · ')}));
  if(k)el.append($('div',{class:'rf',text:'Watched by: '+k.owner}));
  el.append($('button',{class:'lnk kopen',type:'button',text:'Open the measure →',title:'Its definition, lineage and the rows behind it',onclick:()=>openObj(m)}));
  el.addEventListener('pointerenter',e=>tipAt(e,x.tip()));el.addEventListener('pointerleave',tipOff);
  return el;}
function monthChart(b,ctx,m){const s=rdMonths(ctx,m),vals=s.map(p=>p.v),g=GI(m.grain)>GI('month')?m.grain:'month',f=v=>mf(m,v);
  const ser=[{n:labF(b,m),v:vals,c:'var(--s1)'}];
  m.bands.filter(z=>z.k==='typ').forEach(z=>{ser.push({n:z.lab,v:vals.map(()=>z.lo),c:'var(--dim)',dash:'4 4'});
    if(z.hi!=null&&z.hi!==z.lo)ser.push({n:'',v:vals.map(()=>z.hi),c:'var(--dim)',dash:'4 4'});});
  const c=$('div',{class:'tc'});
  c.append($('div',{class:'tct'},[link(labF(b,m),()=>openObj(m))]),lineC(ser,s.map(p=>bLab(g,p.k)),{zero:false,fmt:f,ytick:ax(m),h:150,w:430,l:62}));
  if(ser.length>1)c.append($('div',{class:'lg',html:'<div><i style="background:var(--dim)"></i>dashed: '+esc(ser[1].n)+'</div>'}));
  return c;}
function spk(v,W=74,H=24){const pts=v.map((y,i)=>[i,y]).filter(p=>p[1]!=null);if(pts.length<3)return'';
  const ys=pts.map(p=>p[1]),mx=Math.max(...ys),mn=Math.min(...ys),rg=(mx-mn)||1;
  const P=pts.map(([i,y])=>[2+i/(v.length-1)*(W-7),H-4-(y-mn)/rg*(H-8)]),e=P[P.length-1];
  return`<svg viewBox="0 0 ${W} ${H}" style="width:${W}px;height:${H}px;flex:none" aria-hidden="true"><path d="${P.map((q,i)=>(i?'L':'M')+q[0].toFixed(1)+' '+q[1].toFixed(1)).join('')}" fill="none" stroke="var(--dim)" stroke-width="1.5" stroke-linejoin="round"/>
    <circle cx="${e[0].toFixed(1)}" cy="${e[1].toFixed(1)}" r="2.4" fill="var(--ink-2)"/></svg>`;}
const valEl=i=>$('span',{class:'o-v'},[$('b',{text:i.val}),i.d?$('span',{class:'od '+i.j,text:i.d}):null]);
function cellStack(i){const r=$('div',{class:'o-s'});r.append($('span',{class:'o-lab',text:i.label}),valEl(i));hover(r,i.tip);return r;}
function keyVal(i){const l=$('div',{class:'kv2'});l.append($('span',{class:'o-lab',text:i.label}),$('div',{class:'o-v'},[$('b',{text:i.val}),i.d?$('span',{class:'od '+i.j,text:i.d}):null]));hover(l,i.tip);return l;}
function mixEl(ctx,m,dimId){const dim=MX.dim[dimId],now=rdBy(ctx,m,ctx.r,dimId),was=ctx.cr?rdBy(ctx,m,ctx.cr,dimId):new Map(),keys=[...now.keys()].filter(k=>now.get(k)>0).sort((a,b)=>a-b);
  const tot=keys.reduce((s,k)=>s+now.get(k),0)||1,w=$('div',{class:'mixw'}),bar=$('div',{class:'mixbar'});
  w.append($('span',{class:'o-lab',text:m.short+' by '+dim.name.toLowerCase()}));
  keys.forEach((k,i)=>bar.append($('i',{style:`width:${(now.get(k)/tot*100).toFixed(2)}%;background:${SERIES[i%SERIES.length]}`})));
  w.append(bar,$('div',{class:'eml',html:keys.map((k,i)=>`<span><i style="background:${SERIES[i%SERIES.length]}"></i>${esc(dimLabel(dimId,k))} ${(now.get(k)/tot*100).toFixed(0)}%</span>`).join('')}));
  const tip=()=>`<div style="font-weight:650;margin-bottom:3px">${esc(m.name)}, by ${esc(dim.name.toLowerCase())}</div>`+
    keys.map(k=>`<div class="r"><span>${esc(dimLabel(dimId,k))}</span><b>${mf(m,now.get(k))}${was.get(k)?' · '+pc((now.get(k)/was.get(k)-1)*100):''}</b></div>`).join('');
  tip.m=m;hover(w,tip);return w;}
const leftOut=(n,what)=>n>0?$('div',{class:'base',style:'margin-top:7px',text:plural(n,what)+' not shown.'}):null;
function atLeast(b,ctx,r){if(!b.at_least_of||b.at_least==null)return()=>true;
  const mp=rdBy(ctx,MX.by[b.at_least_of],r,b.by);return k=>(mp.get(k)||0)>=b.at_least;}

/* ---------------- one renderer for each kind of block ---------------- */
const d2=x=>'$'+Math.abs(x).toFixed(2),lc=s=>s[0].toLowerCase()+s.slice(1);
const axU=(u,v)=>u==='money'?(Math.abs(v)>=1e3?fk(v):(v<0?'-':'')+'$'+Math.abs(v).toFixed(Math.abs(v)<10&&v?2:0)):u==='pct'?(v*100).toFixed(1)+'%':u==='days'?v.toFixed(1)+'d':u==='num'?v.toFixed(2):fm(v);
const ax=m=>v=>axU(m.unit,v);
const nothing=()=>note('Nothing to show for this period.');
function rdSeries(ctx,m,r,g){for(const f in ctx.filt)if(!m.dims.includes(f))(ctx.miss[f]=ctx.miss[f]||new Set()).add(m);return mSeries(m,r,g,ctx.filt,true);}
const DRAW={
  headline(b,ctx){const m=MX.by[b.measure],x=item(ctx,m),n=esc(labF(b,m));let t;
    if(ctx.cr&&x.was&&x.now!=null){const g=(x.now/x.was-1)*100,a=b.also&&MX.by[b.also],y=a&&item(ctx,a);
      t=`${n} is <b>${g>=0?'up':'down'} ${Math.abs(g).toFixed(0)}%</b> on the ${BASELAB[S.cmp]}`;
      if(y&&y.now!=null&&y.was!=null){const an=esc(lc(labF(b,a))),still=a.unit==='pct'?Math.abs(y.now-y.was)<.01:Math.abs(y.now-y.was)<Math.abs(y.was)*.03;
        t+=still?`, and ${an} is holding at <b>${mf(a,y.now)}</b>.`:`${(g>0)!==(y.now>y.was)?', but':', and'} ${an} ${y.now>y.was?'rose':'fell'} from <b>${mf(a,y.was)}</b> to <b>${mf(a,y.now)}</b>.`;}
      else t+='.';}
    else t=`${n} is <b>${mf(m,x.now)}</b> for the period.`;
    return $('p',{class:'ovh',html:t});},
  hero(b,ctx){const m=MX.by[b.measure],i=item(ctx,m,labF(b,m)),ms=bk('month',CAL.end),r=$('div',{class:'o-b xl'}),l=$('div',{style:'min-width:0'});
    l.append($('div',{class:'o-lab',text:i.label}),$('div',{class:'o-v'},[$('b',{text:i.val}),i.d?$('span',{class:'od '+i.j,text:i.d}):null]));r.append(l);
    const s=spk(rdMonths(ctx,m,[monBack(ms,12),ms-1]).map(p=>p.v));if(s)r.append($('div',{title:'The last twelve whole months',html:s}));
    hover(r,i.tip);return r;},
  share(b,ctx){const W=MX.by[b.whole],P=b.parts.map(i=>MX.by[i]),cols=['var(--s2)','var(--s4)','var(--s6)','var(--s5)'],rest=b.rest||'left over',box=$('div');
    const per=r=>{if(!r)return null;const w=rd(ctx,W,r);if(!w)return null;const p=P.map(m=>{const v=rd(ctx,m,r);return v==null?null:v/w*100;});
      return p.some(v=>v==null)?null:{p,left:100-p.reduce((a,c)=>a+c,0)};};
    const A=per(ctx.r),B=per(ctx.cr);
    box.append($('div',{class:'o5k'},[$('b',{text:btitle(b)}),...P.map((m,i)=>$('span',{},[$('i',{style:'background:'+cols[i%4]}),lab(b,m)])),$('span',{},[$('i',{style:'background:var(--good)'}),rest])]));
    if(!A){box.append(nothing());return box;}
    const SC=Math.max(100,100-A.left,B?100-B.left:0)*1.02,X=x=>(x/SC*100).toFixed(2)+'%';
    const bar=(label,o,r,dimmed)=>{const el=$('div',{class:'o5b'+(dimmed?' dim':'')}),t=$('div',{class:'o5t'});el.append($('span',{text:label}));
      o.p.forEach((v,i)=>{const m=P[i],s=$('span',{style:`width:${X(v)};background:${cols[i%4]}`,text:d2(v)});
        const tip=()=>`<div style="font-weight:650;margin-bottom:3px">${esc(m.name)}</div><div class="r"><span>${esc(m.name)}</span><b>${mf(m,rd(ctx,m,r))}</b></div><div class="r"><span>${esc(W.name)}</span><b>${mf(W,rd(ctx,W,r))}</b></div><div style="margin-top:5px;color:var(--ink-3)">Click to open the measure</div>`;
        tip.m=m;hover(s,tip);t.append(s);});
      if(o.left>0)t.append($('span',{style:`width:${X(o.left)};background:var(--good)`}));else if(o.left<0)t.append($('div',{class:'over',style:`left:${X(100)};width:${X(-o.left)}`}));
      t.append($('div',{class:'mk',style:`left:${X(100)}`}));
      el.append(t,$('b',{class:o.left>=0?'better':'worse',text:o.left>=0?d2(o.left)+' '+rest:d2(o.left)+' short'}));return el;};
    box.append(bar('This period',A,ctx.r));if(B)box.append(bar(S.cmp==='year'?'Last year':'Prior period',B,ctx.cr,true));
    return box;},
  scorecard(b,ctx){const w=$('div',{class:'sc'});
    w.append($('div',{class:'o6h'},[$('span',{text:b.first_column||''}),$('span',{text:'How much'}),$('span',{text:'How well'}),$('span',{text:'Also'}),$('span')]));
    b.rows.forEach(row=>{const dd=row.dashboard&&DX.by[row.dashboard],I=id=>item(ctx,MX.by[id],lab(b,MX.by[id])),mu=I(row.much),we=I(row.well),r=$('div',{class:'o6r'});
      if(row.section)w.append($('div',{class:'o6sub',text:row.section}));
      const nm=$('div',{class:'o1n'},[$('h3',{text:dd?dd.name:row.label||''})]);
      if(dd)hover(nm,()=>`<div style="font-weight:650;margin-bottom:3px">${esc(dd.name)}</div><div style="color:var(--ink-2)">${esc((dd.question||'')+' '+(dd.desc||''))}</div>`);
      const al=$('div',{class:'o6a'});(row.also||[]).forEach(id=>al.append(cellStack(I(id))));
      if(row.mix)al.append(mixEl(ctx,MX.by[row.mix],row.mix_by));
      r.append(nm,$('div',{class:'o6k '+mu.j},[keyVal(mu)]),$('div',{class:'o6k '+we.j},[keyVal(we)]),al,dd?moreBtn(dd,true):$('span'));w.append(r);});
    w.append($('p',{class:'ovf',html:`Read down a column: <b>how much</b> went through each part, and <b>how well</b> it was done. The bar beside each takes the colour of its change against the ${BASELAB[S.cmp]}: <span class="better">green</span> is better, <span class="worse">red</span> is worse. Hover any number for what it means, click it to open the measure.`}));
    return w;},
  strip(b,ctx){const w=$('div',{class:'o4d'});if(b.title)w.append($('b',{text:b.title}));
    b.measures.forEach(id=>{const m=MX.by[id],i=item(ctx,m,lab(b,m)),e=$('span',{},[i.label+' ',$('b',{text:i.val})]);hover(e,i.tip);w.append(e);});
    const d=b.dashboard&&DX.by[b.dashboard];if(d)w.append(moreBtn(d,true));return w;},
  tiles(b,ctx){return $('div',{class:'kp kpw'},b.measures.map(id=>kpiTile(b,ctx,MX.by[id])));},
  breakdown(b,ctx){const m=MX.by[b.measure],dim=MX.dim[b.by],now=rdBy(ctx,m,ctx.r,b.by),was=ctx.cr?rdBy(ctx,m,ctx.cr,b.by):null,ok=atLeast(b,ctx,ctx.r);
    const det=(b.detail||[]).map(i=>[MX.by[i],rdBy(ctx,MX.by[i],ctx.r,b.by)]);
    let keys=[...now.keys()].filter(k=>k>=0&&now.get(k)&&ok(k));
    keys.sort(b.sort==='order'?(x,y)=>x-y:b.sort==='smallest'?(x,y)=>now.get(x)-now.get(y):(x,y)=>now.get(y)-now.get(x));
    const cut=b.top&&keys.length>b.top?keys.length-b.top:0;if(cut)keys=keys.slice(0,b.top);
    if(!keys.length)return nothing();
    const col=b.over_time==='yes',f=v=>mf(m,v);
    const out=[meter(keys.map((k,i)=>({k:dimLabel(b.by,k),v:now.get(k),c:col?SERIES[i%SERIES.length]:null,
      sub:det.map(([dm,mp])=>{const v=mp.get(k);return`<div class="r"><span>${esc(lab(b,dm))}</span><b>${mf(dm,v===undefined?(dm.base?0:null):v)}</b></div>`;}).join('')+
        (was&&was.get(k)?`<div class="r"><span>${BASELAB[S.cmp]}</span><b>${f(was.get(k))}</b></div>`:'')||`<div class="r"><span>${esc(m.name)}</span><b>${f(now.get(k))}</b></div>`})),{fmt:f})];
    if(col){const all=allMonths(),ser=keys.map((k,i)=>({n:dimLabel(b.by,k),c:SERIES[i%SERIES.length],v:mSeries(m,all,'month',Object.assign({},ctx.filt,{[b.by]:k}),true).map(p=>p.v)}));
      out.push($('div',{style:'height:12px'}),lineC(ser,buckets(all[0],all[1],'month').map(k=>bLab('month',k)),{fmt:f,ytick:ax(m),h:180}),legend_(ser));}
    out.push(leftOut(cut,'more row'));return out;},
  table(b,ctx){const dim=MX.dim[b.by],ms=b.measures.map(i=>MX.by[i]),maps=ms.map(m=>rdBy(ctx,m,ctx.r,b.by)),ok=atLeast(b,ctx,ctx.r);
    const val=(i,k)=>{const v=maps[i].get(k);return v===undefined?(ms[i].base?0:null):v;};
    let keys=[...new Set(maps.flatMap(mp=>[...mp.keys()]))].filter(k=>k>=0&&ok(k)&&ms.some((m,i)=>val(i,k)));
    const si=Math.max(0,b.measures.indexOf(b.sort));keys.sort((x,y)=>(val(si,y)||0)-(val(si,x)||0));
    const top=b.top||40,cut=keys.length>top?keys.length-top:0;keys=keys.slice(0,top);
    if(!keys.length)return nothing();
    const sp=b.spread?b.measures.indexOf(b.spread):-1,all=sp>=0?keys.map(k=>val(sp,k)).filter(v=>v!=null):[];
    const tw=$('div',{class:'tw'}),tb=$('table'),hr=$('tr'),bd=$('tbody');hr.append($('th',{text:dim.name}));
    ms.forEach((m,i)=>{hr.append($('th',{title:m.name},[link(lab(b,m),()=>openObj(m))]));if(i===sp)hr.append($('th',{style:'min-width:110px',text:'against the others'}));});
    keys.forEach(k=>{const tr=$('tr',{style:'cursor:default'});tr.append($('td',{text:dimLabel(b.by,k)}));
      ms.forEach((m,i)=>{const v=val(i,k);tr.append($('td',{class:v?'':'flat',text:v===0?(m.base?'0':'—'):mf(m,v)}));if(i===sp)tr.append($('td',{},[v==null?'':distStrip(all,v,x=>mf(m,x))]));});bd.append(tr);});
    tb.append($('thead',{},[hr]),bd);tw.append(tb);return[tw,leftOut(cut,'more row')];},
  trend(b,ctx){const ms=b.measures.map(i=>MX.by[i]),f=v=>mf(ms[0],v),o={fmt:f,ytick:ax(ms[0]),h:185,zero:ms[0].unit==='money'||ms[0].unit==='count'};let ser,labs;
    if(b.period==='all'){const s=ms.map(m=>rdMonths(ctx,m)),sk=b.skip_first||0;labs=s[0].map(p=>bLab('month',p.k)).slice(sk);
      ser=ms.map((m,i)=>({n:lab(b,m),c:SERIES[i%SERIES.length],v:s[i].map(p=>p.v).slice(sk)}));}
    else{const cm=ms.reduce((x,m)=>GI(m.grain)>GI(x.grain)?m:x,ms[0]),g=GI(cm.grain)>GI(ctx.grain)?cm.grain:ctx.grain,r=snapR(cm,ctx.r);
      if(!r)return nothing();
      const s=ms.map(m=>rdSeries(ctx,m,r,g));labs=s[0].map(p=>bLab(g,p.k));
      ser=ms.map((m,i)=>({n:lab(b,m),c:SERIES[i%SERIES.length],v:s[i].map(p=>p.v)}));
      const cr=b.compare==='yes'&&ctx.cr&&snapR(cm,ctx.cr);
      if(cr)ser.push({n:lab(b,ms[0])+', '+BASELAB[S.cmp],c:'var(--dim)',dash:'5 4',v:rdSeries(ctx,ms[0],cr,g).map(p=>p.v).slice(0,labs.length)});
}
    return[lineC(ser,labs,o),ser.length>1?legend_(ser):null];},
  monthly(b,ctx){return $('div',{class:'tgrid'},b.measures.map(id=>monthChart(b,ctx,MX.by[id])));},
  statement(b,ctx){const its=b.measures.map(i=>item(ctx,MX.by[i],labF(b,MX.by[i]))),mx=Math.max(...its.map(x=>Math.abs(x.now||0)))||1,w=$('div',{class:'ml'});
    its.forEach((x,i)=>{const el=$('div',{class:'mr'}),t=$('div',{class:'mt'});
      t.append($('div',{class:'mf',style:`width:${(Math.abs(x.now||0)/mx*100).toFixed(1)}%;background:${SERIES[i%SERIES.length]}`}));
      el.append($('span',{text:x.label}),t,$('span',{class:'mv'},[x.val,x.d?$('span',{class:'od '+x.j,style:'margin-left:7px',text:x.d}):null]));hover(el,x.tip);w.append(el);});
    const m0=MX.by[b.measures[0]],rr=snapR(m0,ctx.r);
    return[w,rr&&!sameR(rr,ctx.r)?$('div',{class:'base',style:'margin-top:7px',text:'Whole '+m0.grain+'s only: '+(bk('month',rr[0])===bk('month',rr[1])?fmtMon(rr[0]):fmtMon(rr[0])+' to '+fmtMon(rr[1]))+'.'}):null];},
  movers(b,ctx){const m=MX.by[b.measure],cnt=b.count&&MX.by[b.count];
    if(!ctx.cr)return note('Pick a comparison to see what moved.');
    const A=rd(ctx,m,ctx.r),B=rd(ctx,m,ctx.cr),overall=B?(A-B)/B:0,out=[],apart=(b.apart||0)/100,floor=b.at_least||0;
    b.across.forEach(dd=>{const a=rdBy(ctx,m,ctx.r,dd),z=rdBy(ctx,m,ctx.cr,dd),na=cnt?rdBy(ctx,cnt,ctx.r,dd):null,nz=cnt?rdBy(ctx,cnt,ctx.cr,dd):null;
      new Set([...a.keys(),...z.keys()]).forEach(k=>{const x=a.get(k)||0,y=z.get(k)||0;
        if(k<0||Math.min(x,y)<floor||!y)return;      // both sides have to be material: something that barely existed before has not moved, it has appeared
        const p=(x-y)/y,ex=Math.abs(p-overall);if(ex<apart)return;
        let why='';if(cnt){const n1=na.get(k)||0,n0=nz.get(k)||0,vol=n0?(n1-n0)*(y/n0):0,size=n0&&n1?(x/n1-y/n0)*n0:0;why=Math.abs(vol)>Math.abs(size)?'mostly more or fewer '+lc(cnt.short):'mostly '+lc(m.short)+' for each of the '+lc(cnt.short);}
        out.push({dim:MX.dim[dd],name:dimLabel(dd,k),d:x-y,p,why,score:Math.abs(x-y)*(1+ex)});});});
    out.sort((x,y)=>y.score-x.score);const top=out.slice(0,b.top||6),hl=$('div',{class:'hl'});
    hl.append($('p',{class:'base',style:'margin:0 0 6px;font-size:11.5px',text:m.name+' as a whole moved '+pc(overall*100)+' against the '+BASELAB[S.cmp]+'. Listed: slices at least '+(b.apart||0)+' points away from that'+(floor?', with at least '+mf(m,floor)+' in both periods':'')+', ranked by how much moved.'}));
    if(!top.length)hl.append($('p',{class:'base',style:'margin:4px 0',text:'Nothing moved that far from the whole.'}));
    top.forEach(h=>{const up=h.d>=0,row=$('div',{class:'hr',style:'cursor:default'}),tx=$('div',{class:'tx'});
      row.append($('div',{class:'ic',style:`background:color-mix(in srgb,var(${up?'--good':'--crit'}) 15%,transparent);color:var(${up?'--good':'--crit'})`,text:up?'▲':'▼'}));
      tx.append($('b',{text:h.name}),$('span',{text:h.dim.name+' · '+pc(h.p*100)+' against '+pc(overall*100)+' as a whole'+(h.why?' · '+h.why:'')}));
      row.append(tx,$('div',{class:'amt'},[(h.d>=0?'+':'')+mf(m,h.d),$('small',{text:lc(m.short)+' moved'})]));hl.append(row);});
    return[hl,leftOut(out.length-top.length,'more slice')];},
  notes(b){return $('div',{class:'about'},b.measures.map(id=>{const m=MX.by[id];
    if(!m.about)return $('div',{class:'teach'},[$('h4',{},[link(m.name,()=>openObj(m))]),$('p',{text:m.desc})]);
    const t=aboutBody(m,true);t.append($('p',{class:'base',text:'Reviewed '+m.about.review+' · watched by: '+m.about.owner}));return t;}));},
  query(b,ctx){const P=QPROTO[b.id];
    if(!P)return $('div',{class:'callout',text:'The query runs against the last build. This prototype has no database, so only the queries that shipped with the snapshot have a result to draw.'});
    const R=P(ctx),ci=n=>R.cols.findIndex(c=>c.n===n),fmt=(c,v)=>v==null?'—':c.u?mf({unit:c.u},v):String(v);
    if(b.draw==='bars'){const li=ci(b.label),vi=ci(b.value),det=(b.detail||[]).map(ci).filter(i=>i>=0),u={unit:b.unit||'count'};
      if(li<0||vi<0)return $('div',{class:'callout c',text:'The query does not return a column called '+(li<0?b.label:b.value)+'.'});
      const rows=R.rows.filter(r=>r[vi]!=null);if(!rows.length)return nothing();
      return meter(rows.map(r=>({k:String(r[li]),v:r[vi],sub:det.map(i=>`<div class="r"><span>${esc(R.cols[i].n)}</span><b>${fmt(R.cols[i],r[i])}</b></div>`).join('')})),{fmt:v=>mf(u,v)});}
    if(b.draw==='line'){const xi=ci(b.x),u={unit:b.unit||'count'},f=v=>mf(u,v),ser=(b.series||[]).map((n,i)=>({n,c:SERIES[i%SERIES.length],v:R.rows.map(r=>r[ci(n)])}));
      if(xi<0||ser.some(s=>ci(s.n)<0))return $('div',{class:'callout c',text:'The query does not return every column the line needs.'});
      const det=(b.detail||[]).map(ci).filter(i=>i>=0);
      return[lineC(ser,R.rows.map(r=>String(r[xi])),{fmt:f,ytick:v=>axU(u.unit,v),h:180,zero:false}),det.length?$('div',{class:'lg'},R.rows.map(r=>$('div',{text:r[xi]+': '+det.map(i=>fmt(R.cols[i],r[i])+' '+R.cols[i].n).join(', ')}))):null];}
    const n=R.n==null?R.rows.length:R.n,lim=b.limit==null?12:b.limit,rows=R.rows.slice(0,lim),head=$('div',{style:'display:flex;gap:16px;flex-wrap:wrap;margin-bottom:9px'});
    head.append($('div',{},[$('div',{class:'lbl',text:'rows returned'}),$('div',{class:'mv',style:'font-size:17px',text:fm(n)})]));
    if(b.sum&&R.sums&&R.sums[b.sum]!=null)head.append($('div',{},[$('div',{class:'lbl',text:'sum of '+b.sum}),$('div',{class:'mv',style:'font-size:17px',text:fmt(R.cols[ci(b.sum)]||{},R.sums[b.sum])})]));
    if(!rows.length)return head;
    const tw=$('div',{class:'tw'}),tb=$('table'),bd=$('tbody');tb.append($('thead',{},[$('tr',{},R.cols.map(c=>$('th',{class:c.u?'':'tx',text:c.n})))]));
    rows.forEach(r=>bd.append($('tr',{style:'cursor:default'},r.map((v,i)=>$('td',{class:R.cols[i].u?'':'tx',text:fmt(R.cols[i],v)})))));tb.append(bd);tw.append(tb);
    return[head,tw,n>rows.length?$('div',{class:'base',style:'margin-top:7px',text:'The first '+rows.length+' of '+fm(n)+'.'}):null];}};

/* ---------------- a block on the page: framed, checked, and in Manage movable ---------------- */
function blockErr(d,b){const ms=[...new Set(b.errs.filter(e=>e.m).map(e=>e.m))];
  return[$('div',{class:'callout c'},[$('b',{text:'This block cannot be drawn'}),$('ul',{class:'does',style:'margin:5px 0 0'},b.errs.map(e=>$('li',{text:e.text}))),
    ms.length?$('div',{class:'chips',style:'margin-top:7px'},ms.map(m=>mTag(m))):null,
    $('div',{class:'acts mg',style:'margin:8px 0 0'},[act('Edit block',()=>blockEditor(d,b))])])];}
function blockEl(d,b,ctx,plain){const T=BT[b.type],w=$('div',{class:'blk w-'+(WIDTH[b.width]?b.width:'full'),id:'blk-'+b.id}),bb=drawable(b);let body;
  if(!plain){const i=d.blocks.indexOf(b);
    w.append($('div',{class:'btools mg'},[$('span',{class:'lbl',text:T?T.name:b.type}),link('Edit',()=>blockEditor(d,b)),
      i>0?link('Move up',()=>moveBlock(d,b,-1)):null,i<d.blocks.length-1?link('Move down',()=>moveBlock(d,b,1)):null,link('Remove',()=>removeBlock(d,b)),
      $('span',{class:'sp'}),link('How it is declared',()=>blockDrawer(d,b))]));}
  if(!bb)body=blockErr(d,b);
  else{try{body=[].concat(DRAW[b.type](bb,ctx)).filter(Boolean);}
    catch(e){console.error(e);body=[$('div',{class:'callout c',text:'This block could not be drawn: '+e.message})];}
    if(b.errs.length)body.push($('div',{class:'callout c',style:'margin-top:9px'},[$('b',{text:'Left out. '}),b.errs.map(e=>e.text).join(' ')]));}
  if(d.surface!=='sheet'&&(!bb||!T.bare))w.append(card(btitle(b),b.note,body));
  else{if(!bb||(b.title&&b.type!=='share'&&b.type!=='strip')||!T.bare)w.append($('div',{class:'bh'},[$('h3',{text:btitle(b)}),b.note?$('p',{text:b.note}):null]));
    else if(b.note&&b.type!=='headline')body.push($('div',{class:'base',style:'margin-top:6px;font-size:11px',text:b.note}));
    w.append(...body);}
  return w;}

/* ---------------- the filter bar: period and comparison, and one select for each dimension the dashboard declares ---------------- */
function placeBar(d,ctx,out){const box=fbar.querySelector('#fdims'),c=fbar.querySelector('#chips');box.replaceChildren();c.replaceChildren();
  d.filters.map(f=>MX.dim[f]).filter(Boolean).forEach(x=>{const s=$('select',{class:'sel','aria-label':x.name,id:'f-'+x.id});
    s.append($('option',{value:'',text:'All'}));x.labels.forEach((n,i)=>s.append($('option',{value:String(i),text:n})));
    s.value=S.filt[x.id]==null?'':String(S.filt[x.id]);
    s.addEventListener('change',()=>{if(s.value==='')delete S.filt[x.id];else S.filt[x.id]=+s.value;show(S.view);});
    box.append($('div',{class:'grp'},[$('span',{class:'lbl',text:x.name}),s]));
    if(S.filt[x.id]!=null){const chip=$('button',{class:'fchip',type:'button'},[$('span',{text:x.name+' '}),$('b',{text:x.labels[S.filt[x.id]]}),$('span',{text:'×'})]);
      chip.addEventListener('click',()=>{delete S.filt[x.id];show(S.view);});c.append(chip);}});
  fbar.hidden=false;out.append(fbar);}
function missNote(d,ctx){const fs=Object.keys(ctx.miss);if(!fs.length)return null;
  return $('div',{class:'callout'},fs.map(f=>{const ms=[...ctx.miss[f]];
    return $('div',{},[$('b',{text:'The '+MX.dim[f].name.toLowerCase()+' filter does not reach '+plural(ms.length,'measure')+' here. '}),
      'They have no such split, so they are shown unfiltered: '+ms.slice(0,6).map(m=>m.name).join(', ')+(ms.length>6?' and '+(ms.length-6)+' more':'')+'.']);}));}

/* ---------------- the list of dashboards ---------------- */
const lastCh=d=>d.cfg.changes.length?d.cfg.changes.map(c=>c.at).sort().pop():null;
V.dashboards={t:'Dashboards',data:1,head:listHead('Dashboards',()=>plural(DX.list.length,'page')+' of measures, each one declared as a list of blocks',[act('Add a dashboard',()=>dashEditor(null),'pri')]),build(){
  return card('','',listTable({id:'dashboards',items:[...DX.list].sort((a,b)=>a.rank-b.rank),ph:'Search dashboards',onRow:openDash,sorted:'open issues first, then key objects',
    filters:[{id:'state',opts:[['','Any state'],['open','With open issues'],['broken','With a block that cannot be drawn'],['key','Key: listed in the menu'],['ok','No open issues']],
        test:(d,v)=>v==='open'?d.issues.length>0:v==='broken'?d.blocks.some(b=>b.errs.length):v==='key'?d.star:!d.issues.length},
      {id:'origin',opts:[['','Pack and local'],['pack','From the pack'],['local','Local: made here'],['changed','Changed here']],test:(d,v)=>v==='pack'?!!d.cfg.pack:v==='local'?!d.cfg.pack:d.cfg.changes.length>0},
      {id:'filter',opts:[['','Filtered by anything'],...MX.dims.map(x=>[x.id,'Can be filtered by '+x.name.toLowerCase()])],test:(d,v)=>d.filters.includes(v)}],
    cols:[{n:'Dashboard',get:d=>d.name,cell:d=>nameCell(d)},{n:'State',get:d=>d.rank,cell:stChip},{n:'Question',get:d=>d.question||'',wrap:1},
      {n:'Blocks',get:d=>d.blocks.length,num:1},{n:'Measures',get:d=>d.measures.length,num:1},
      {n:'Filters',get:d=>d.filters.map(f=>MX.dim[f]?MX.dim[f].name:f).join(', ')},
      {n:'Origin',get:d=>d.cfg.pack?'Pack':'Local'},{n:'Last changed here',get:d=>lastCh(d)||'',cell:d=>lastCh(d)?fDate(lastCh(d)):'·'}]}));}};

/* ---------------- one dashboard ---------------- */
const keyAct=d=>act(d.star?'Unmark as key':'Mark as key',()=>{d.star=!d.star;logCh(d,d.star?'marked as key: listed in the menu':'unmarked as key');reDash();show(d.route);});
PAGE.dashboard={data:1,nav:()=>'dashboards',
  head:d=>{const r=range(S.per);return pageHead({crumb:['Dashboards','dashboards'],kind:'Dashboard',title:d.name,o:d,
    sub:(OS.tab[d.route]||'view')==='view'?fmtDay(r[0])+' – '+fmtDay(r[1])+(S.cmp!=='none'?' · vs '+BASELAB[S.cmp]:''):null,
    acts:[act('Add a block',()=>blockEditor(d,null),'pri'),act('Edit dashboard',()=>dashEditor(d)),act('Duplicate',()=>dupDash(d)),keyAct(d),act('Retire',()=>retireDash(d))]});},
  build(d){const out=$('div',{class:'grid'}),tab=OS.tab[d.route]||'view';
    out.append(tabs([['view','View'],['blocks','Blocks',d.blocks.length],['lineage','Lineage',d.measures.length],['config','Definition']],tab,k=>setTab(d,k)));
    if(tab==='blocks')blocksTab(d,out);else if(tab==='lineage')dashLineage(d,out);else if(tab==='config')dashDef(d,out);else dashView(d,out);
    return out;}};
function dashView(d,out){const ctx=dctx(d);placeBar(d,ctx,out);
  if(d.question||d.desc)out.append($('p',{class:'pq'},[$('b',{text:d.question||''}),d.desc?' '+d.desc:'']));
  const g=$('div',{class:'dgrid'});d.blocks.forEach(b=>g.append(blockEl(d,b,ctx)));
  if(!d.blocks.length)out.append($('div',{class:'callout'},['This dashboard has no blocks yet.',$('div',{class:'acts mg',style:'margin:8px 0 0'},[act('Add a block',()=>blockEditor(d,null),'pri')])]));
  else out.append(d.surface==='sheet'?$('div',{class:'ov'},[g]):g);
  const mn=missNote(d,ctx);if(mn)out.insertBefore(mn,fbar.nextSibling);
  if(d.measures.length)out.append(card('Measures on this dashboard','Every number above is read from one of these. Each opens its definition, its lineage and the rows behind it.',
    $('div',{class:'chips'},[...d.measures.slice(0,24).map(m=>mTag(m)),d.measures.length>24?link('and '+(d.measures.length-24)+' more, under Lineage',()=>setTab(d,'lineage')):null])));}
function blocksTab(d,out){const tb=$('table',{class:'mini'}),bd=$('tbody');
  tb.innerHTML='<thead><tr><th>#</th><th class="tx">Block</th><th class="tx">Kind</th><th>Measures</th><th class="tx">Split by</th><th class="tx">Width</th><th class="tx">State</th></tr></thead>';
  d.blocks.forEach((b,i)=>{const T=BT[b.type],tr=$('tr');
    tr.append($('td',{text:String(i+1)}),$('td',{class:'tx wrap',text:btitle(b)}),$('td',{class:'tx',text:T?T.name:b.type}),$('td',{text:b.refs.ms.length?String(b.refs.ms.length):'·'}),
      $('td',{class:'tx',text:b.refs.dims.map(x=>MX.dim[x]?MX.dim[x].name:x).join(', ')||'·'}),$('td',{class:'tx',text:WIDTH[b.width]||WIDTH.full}),
      $('td',{class:'tx'},[b.errs.length?chipX(drawable(b)?'w':'c',drawable(b)?'△':'!',drawable(b)?plural(b.errs.length,'measure')+' left out':'Cannot be drawn'):chipX('g','●','Draws')]));
    tr.addEventListener('click',()=>blockDrawer(d,b));bd.append(tr);});
  tb.append(bd);
  out.append(card('Blocks','What the dashboard is made of, in the order it is drawn. Each block is one of '+plural(Object.keys(BT).length,'kind')+' and names its measures and dimensions by id. Click one for its declaration.',
    d.blocks.length?[$('div',{class:'tw0'},[tb]),$('div',{class:'acts mg',style:'margin:10px 0 0'},[act('Add a block',()=>blockEditor(d,null),'pri')])]
      :[note('No blocks yet.'),$('div',{class:'acts mg',style:'margin:10px 0 0'},[act('Add a block',()=>blockEditor(d,null),'pri')])]));
  const used=[...new Set(d.blocks.map(b=>b.type))].filter(t=>BT[t]);
  out.append(card('Kinds of block','The whole set. A dashboard is drawn by these and nothing else.',kv(Object.entries(BT).map(([k,T])=>[T.name+(used.includes(k)?' · used here':''),T.what]))));}
function dashLineage(d,out){const head=$('div',{class:'c'}),flow=$('div',{class:'flow',style:'margin:0'});
  const cin=$('div',{class:'fcol'},[$('div',{class:'lbl',text:'Reads'})]);
  d.measures.slice(0,5).forEach(m=>cin.append(mTag(m)));if(d.measures.length>5)cin.append($('span',{class:'base',text:'and '+(d.measures.length-5)+' more, listed below'}));
  if(!d.measures.length)cin.append($('span',{class:'base',text:'No measures yet'}));
  const cm=$('div',{class:'fcol mid'},[$('div',{class:'lbl',text:'Dashboard'}),$('div',{class:'fbox'},[$('b',{text:d.name}),$('span',{text:d.id}),$('span',{text:plural(d.blocks.length,'block')})])]);
  const co=$('div',{class:'fcol'},[$('div',{class:'lbl',text:'Opened from'})]);
  d.linkedFrom.slice(0,5).forEach(x=>co.append(dashTag(x)));if(d.star)co.append($('span',{class:'tag s',text:'the menu'}));
  if(d.id===DCFG.home)co.append($('span',{class:'tag s',text:'opens first'}));
  if(!d.linkedFrom.length&&!d.star)co.append($('span',{class:'base',text:'The list of dashboards only'}));
  flow.append(cin,$('div',{class:'arr','aria-hidden':'true',text:'→'}),cm,$('div',{class:'arr','aria-hidden':'true',text:'→'}),co);head.append(flow);out.append(head);
  const where=m=>d.blocks.filter(b=>b.refs.ms.includes(m.id));
  out.append(card('Measures','Every number on the dashboard comes from one of these. A change to a measure is checked against the dashboards that show it before it is saved.',
    listTable({id:'dl-'+d.id,items:[...d.measures].sort((a,b)=>a.rank-b.rank),ph:'Search measures',onRow:openObj,sorted:'open issues first',
      cols:[{n:'Measure',get:m=>m.name,cell:m=>nameCell(m)},{n:'State',get:m=>m.rank,cell:stChip},{n:'In blocks',get:m=>where(m).map(btitle).join(', '),wrap:1},
        {n:'Topic',get:m=>topicOf(m)[1]},{n:'Finest',get:m=>GI(m.grain),cell:m=>m.grain},{n:'Data through',get:m=>m.thru||'',cell:m=>m.thru?fDate(m.thru):'—'}]})));
  if(d.dims.length)out.append(card('Dimensions','What the dashboard can be filtered by, and what its blocks split measures by.',kv(d.dims.map(x=>[x.name,$('div',{class:'chips'},[dimTag(x),
    $('span',{class:'base',text:[d.filters.includes(x.id)?'filter':null,d.blocks.some(b=>b.refs.dims.includes(x.id))?'split in '+plural(d.blocks.filter(b=>b.refs.dims.includes(x.id)).length,'block'):null].filter(Boolean).join(' · ')})])]))));
  const up=new Map();d.measures.forEach(m=>m.up.forEach(u=>{const e=up.get(u.o.id)||{o:u.o,ms:new Set()};e.ms.add(m);up.set(u.o.id,e);}));
  const q=d.blocks.filter(b=>b.type==='query');q.forEach(b=>(b.reads||[]).forEach(i=>{const o=srcObj(i);if(o&&!up.has(i))up.set(i,{o,ms:new Set(),q:1});else if(o)up.get(i).q=1;}));
  if(up.size)out.append(card('Stands on','The models and datasets under those measures'+(q.length?', and what the query blocks read':'')+'. An open issue here is an open issue for the dashboard.',
    listTable({id:'du-'+d.id,items:[...up.values()].sort((a,b)=>a.o.rank-b.o.rank),ph:'Search objects',onRow:x=>openObj(x.o),sorted:'open issues first',
      cols:[{n:'Object',get:x=>oname(x.o),cell:x=>nameCell(x.o,x.o.kind==='dataset')},{n:'Kind',get:x=>KIND[x.o.kind]},{n:'State',get:x=>x.o.rank,cell:x=>stChip(x.o)},
        {n:'Measures here',get:x=>x.ms.size,num:1},{n:'Read by a query block',get:x=>x.q?'yes':'',cell:x=>x.q?'yes':'·'}]})));
  if(d.links.length)out.append(card('Opens','Dashboards its blocks link to.',$('div',{class:'chips'},d.links.map(dashTag))));}
const declV=v=>Array.isArray(v)?v.join(', '):typeof v==='string'&&/[^\w.\-]/.test(v)?'"'+v+'"':String(v);
function declObj(o,ind,L){Object.entries(o).forEach(([k,v])=>{if(SKIP.includes(k)||v==null||v===''||(Array.isArray(v)&&!v.length))return;
  if(k==='sql'){L.push(ind+'sql');v.split('\n').forEach(l=>L.push(ind+'    '+l));}
  else if(Array.isArray(v)&&typeof v[0]==='object')v.forEach(r=>{L.push(ind+k.replace(/s$/,'')+' {');declObj(r,ind+'    ',L);L.push(ind+'}');});
  else if(typeof v==='object'&&!Array.isArray(v))Object.entries(v).forEach(([a,c])=>L.push(ind+k.replace(/s$/,'').padEnd(14)+a+' = '+declV(c)));
  else L.push(ind+k.padEnd(14)+declV(v));});}
function declBlock(b,ind=''){const L=[ind+'block '+b.id+' '+b.type+' {'];declObj(b,ind+'    ',L);L.push(ind+'}');return L.join('\n');}
function declDash(d){const L=['dashboard '+d.id+' {'],p=(k,v)=>L.push('    '+k.padEnd(14)+v);
  p('name','"'+d.name+'"');if(d.question)p('question','"'+d.question+'"');if(d.desc)p('description','"'+d.desc+'"');
  if(d.star)p('key','yes');if(d.id===DCFG.home)p('opens_first','yes');p('surface',d.surface);p('filters',d.filters.join(', ')||'none');
  d.blocks.forEach(b=>L.push('',declBlock(b,'    ')));L.push('}');return L.join('\n');}
function dashDef(d,out){
  out.append(card('Definition','A dashboard is a list of blocks. It holds no calculation of its own: each block names measures and dimensions from the catalog, and the numbers are read from them with the period and filters chosen on the page.',
    kv([['Name',d.name],['Question',d.question||'Not set'],['Description',d.desc||'Not set'],['Blocks',$('div',{},[link(plural(d.blocks.length,'block'),()=>setTab(d,'blocks'))])],
      ['Reads',$('div',{},[link(plural(d.measures.length,'measure'),()=>setTab(d,'lineage'))])],
      ['Filters',d.filters.length?$('div',{class:'chips'},d.filters.map(f=>MX.dim[f]?dimTag(MX.dim[f]):$('span',{class:'tag s',text:f+' (no such dimension)'}))):'None'],
      ['Drawn as',d.surface==='sheet'?'One sheet: the blocks sit together on one panel':'Cards: each block is its own card'],
      ['In the menu',d.star?'Yes: it is marked as key':'No: reached from the list of dashboards'],d.id===DCFG.home?['Opens first','Yes']:null,
      ['Data through',d.thru?fullDay(dix(pt(d.thru))):'—']])));
  out.append(cfgCard(d,declDash(d),[act('Edit dashboard',()=>dashEditor(d)),act('Add a block',()=>blockEditor(d,null))]));}
function blockDrawer(d,b){const T=BT[b.type],R=b.refs,ok=!b.errs.length;
  drawer($('h3',{text:btitle(b)}),$('div',{class:'sub',text:(T?T.name:b.type)+' · block '+b.id+' on '+d.name}),
    T?sec('What this kind of block does',note(T.what)):null,
    sec('State',ok?$('div',{class:'ck g'},[$('i',{text:'✓'}),$('span',{text:'Reads correctly: everything it names exists and can be calculated.'})])
      :$('div',{class:'callout c'},[$('b',{text:drawable(b)?'Drawn without what cannot be calculated':'Cannot be drawn'}),$('ul',{class:'does',style:'margin:5px 0 0'},b.errs.map(e=>$('li',{text:e.text})))])),
    sec('Declared',$('pre',{class:'cfg',text:declBlock(b)})),
    R.ms.length?sec('Measures',$('div',{class:'chips'},R.ms.map(i=>MX.by[i]?mTag(MX.by[i]):$('span',{class:'tag s',text:i+' (no such measure)'})))):null,
    R.dims.length?sec('Dimensions',$('div',{class:'chips'},R.dims.map(i=>MX.dim[i]?dimTag(MX.dim[i]):$('span',{class:'tag s',text:i+' (no such dimension)'})))):null,
    R.dash.length?sec('Opens',$('div',{class:'chips'},R.dash.map(i=>DX.by[i]?dashTag(DX.by[i]):$('span',{class:'tag s',text:i+' (no such dashboard)'})))):null,
    b.type==='query'&&b.reads?sec('Reads',$('div',{class:'chips'},b.reads.map(i=>srcObj(i)?objTag(srcObj(i)):$('span',{class:'tag s',text:i+' (not set up here)'})))):null,
    $('div',{class:'acts mg',style:'margin:0'},[act('Edit block',()=>blockEditor(d,b),'pri'),act('Remove',()=>removeBlock(d,b))]));}

/* ---------------- manage: these are applied, because a dashboard is drawn here from its declaration ---------------- */
const ME='You, in this session';
const clean=b=>{const o={};Object.keys(b).forEach(k=>{if(b[k]!==undefined&&(!SKIP.includes(k)||k==='id'||k==='type'))o[k]=JSON.parse(JSON.stringify(b[k]));});return o;};
function logCh(d,what){d.cfg.changes.push({at:O.now.slice(0,16),by:ME,what});}
const applied=()=>$('div',{class:'callout',text:'Saved changes are applied here straight away, because the page is drawn from the declaration. They are written to the change log as local changes'+
  ' and last until the page is reloaded: this prototype has nowhere to keep them.'});
function moveBlock(d,b,by){const i=d.blocks.indexOf(b),j=i+by;if(j<0||j>=d.blocks.length)return;
  d.blocks.splice(i,1);d.blocks.splice(j,0,b);logCh(d,'moved block '+b.id+(by<0?' up':' down'));reDash();show(d.route);}
function removeBlock(d,b){const lost=b.refs.ms.map(i=>MX.by[i]).filter(m=>m&&!d.blocks.some(x=>x!==b&&x.refs.ms.includes(m.id)));
  const res=$('div',{style:'margin-top:10px'});
  drawer($('h3',{text:'Remove '+btitle(b)}),$('div',{class:'sub',text:(BT[b.type]?BT[b.type].name:b.type)+' · block '+b.id+' on '+d.name}),
    sec('What this does',$('ul',{class:'does'},[$('li',{text:'Takes the block off the dashboard. Its declaration stays in the change log and can be restored from there.'}),
      $('li',{text:lost.length?plural(lost.length,'measure')+' would no longer be on this dashboard. The measures themselves are not touched.':'Every measure it shows is also in another block here, so the dashboard reads the same measures as before.'}),
      d.cfg.pack?$('li',{text:'The dashboard comes from pack '+d.cfg.pack+', so this is kept as a local change and survives a pack update.'}):null])),
    lost.length?sec('No longer on this dashboard',$('div',{class:'chips'},lost.map(m=>mTag(m)))):null,applied(),
    $('div',{class:'acts',style:'margin:10px 0 0'},[$('button',{class:'btn sm pri',type:'button',text:'Remove',onclick:()=>{d.blocks.splice(d.blocks.indexOf(b),1);
      logCh(d,'removed block '+b.id+' ('+b.type+')');reDash();closeDr();show(d.route);}}),$('button',{class:'btn sm',type:'button',text:'Cancel',onclick:closeDr})]),res);}
const newId=(d,t)=>{let i=1,id=t;while(d.blocks.some(b=>b.id===id))id=t+'_'+(++i);return id;};
/* the form is generated from the fields each kind of block declares; what is offered comes from the catalog */
function blockEditor(d,b0){const isNew=!b0,x=b0?clean(b0):{type:'tiles',measures:[]};
  const form=$('div',{class:'form'}),chk=$('div',{class:'grid',style:'gap:9px'}),prev=$('div',{class:'bprev'}),res=$('div',{style:'margin-top:10px'});
  const uid=()=>'f-'+Math.random().toString(36).slice(2,8),fld=(l,el)=>{el.id=uid();return $('label',{for:el.id},[l,el]);};
  const mOpts=(sel,cur,none)=>{if(none)sel.append($('option',{value:'',text:none}));
    MCFG.topics.forEach(t=>{const g=$('optgroup',{label:t[1]});MX.list.filter(m=>m.topic===t[0]).forEach(m=>g.append($('option',{value:m.id,text:m.name+(m.ok?'':' (cannot be calculated)')})));if(g.children.length)sel.append(g);});
    if(cur&&!MX.by[cur])sel.append($('option',{value:cur,text:cur+' (no such measure)'}));sel.value=cur||'';};
  function widget(o,[k,kind,l,opt={}]){
    if(kind==='m'){const s=$('select');mOpts(s,o[k],opt.opt?'None':'Choose a measure…');s.addEventListener('change',()=>{if(s.value)o[k]=s.value;else delete o[k];build();});return fld(l,s);}
    if(kind==='ms'){const list=o[k]=o[k]||[],box=$('div',{class:'mlist'});
      list.forEach((id,i)=>box.append($('div',{class:'mrow'},[$('span',{text:MX.by[id]?MX.by[id].name:id+' (no such measure)'}),
        i?link('up',()=>{list.splice(i-1,0,list.splice(i,1)[0]);build();}):null,link('remove',()=>{list.splice(i,1);build();})])));
      const s=$('select',{'aria-label':'Add a measure to '+l});mOpts(s,'','Add a measure…');s.addEventListener('change',()=>{if(s.value&&!list.includes(s.value))list.push(s.value);build();});
      box.append(s);return $('div',{class:'fl'},[$('span',{text:l}),box]);}
    if(kind==='dim'||kind==='dims'){const ms=[].concat(opt.of||[]).flatMap(f=>[].concat(o[f]||[])).map(i=>MX.by[i]).filter(Boolean),can=dm=>ms.every(m=>m.dims.includes(dm.id));
      if(kind==='dim'){const s=$('select');s.append($('option',{value:'',text:opt.opt?'None':'Choose a dimension…'}));
        MX.dims.forEach(dm=>s.append($('option',{value:dm.id,text:dm.name+(can(dm)?'':' (not on every measure here)'),disabled:can(dm)||o[k]===dm.id?null:''})));
        s.value=o[k]||'';s.addEventListener('change',()=>{if(s.value)o[k]=s.value;else delete o[k];build();});return fld(l,s);}
      const cur=o[k]=o[k]||[],box=$('div',{class:'cks'});
      MX.dims.forEach(dm=>{const cb=$('input',{type:'checkbox',disabled:can(dm)||cur.includes(dm.id)?null:''});cb.checked=cur.includes(dm.id);
        cb.addEventListener('change',()=>{if(cb.checked)cur.push(dm.id);else cur.splice(cur.indexOf(dm.id),1);run();});box.append($('label',{title:can(dm)?'':'Not on every measure here'},[cb,dm.name]));});
      return $('div',{class:'fl'},[$('span',{text:l}),box]);}
    if(kind==='dash'){const s=$('select');s.append($('option',{value:'',text:opt.opt?'Nothing':'Choose a dashboard…'}));
      DX.list.filter(y=>y!==d).forEach(y=>s.append($('option',{value:y.id,text:y.name})));s.value=o[k]||'';
      s.addEventListener('change',()=>{if(s.value)o[k]=s.value;else delete o[k];run();});return fld(l,s);}
    if(kind==='pick'){const s=$('select'),first=opt.opts[0][0];opt.opts.forEach(([v,t])=>s.append($('option',{value:v,text:t})));
      if(!opt.opt&&o[k]==null)o[k]=first;s.value=o[k]||first;
      s.addEventListener('change',()=>{if(s.value&&(s.value!==first||!opt.opt))o[k]=s.value;else delete o[k];run();});return fld(l,s);}
    if(kind==='sql'){const t=$('textarea',{style:'min-height:150px'});t.value=o[k]||'';t.addEventListener('input',()=>{o[k]=t.value;run();});return fld(l,t);}
    if(kind==='rows'){const rows=o[k]=o[k]||[],box=$('div',{class:'grid',style:'gap:8px'});
      rows.forEach((r,i)=>{const f=$('div',{class:'rowed form'});
        f.append($('div',{class:'mrow'},[$('b',{text:'Row '+(i+1)}),i?link('up',()=>{rows.splice(i-1,0,rows.splice(i,1)[0]);build();}):null,link('remove',()=>{rows.splice(i,1);build();})]));
        opt.of.forEach(F=>f.append(widget(r,F)));box.append(f);});
      box.append($('button',{class:'btn sm',type:'button',text:'Add a row',onclick:()=>{rows.push({});build();}}));return $('div',{class:'fl'},[$('span',{text:l}),box]);}
    const e=$('input',{type:'text',value:o[k]==null?'':Array.isArray(o[k])?o[k].join(', '):String(o[k]),inputmode:kind==='num'?'decimal':null});
    e.addEventListener('input',()=>{const v=e.value.trim();
      if(!v)delete o[k];else if(kind==='num'){if(Number.isFinite(+v))o[k]=+v;}else if(kind==='objs'||kind==='list')o[k]=v.split(',').map(s=>s.trim()).filter(Boolean);else o[k]=e.value;run();});
    return fld(l+(kind==='objs'?' (models or datasets, separated by commas)':kind==='list'?' (separated by commas)':''),e);}
  function build(){form.replaceChildren();const T=BT[x.type];
    if(isNew){const s=$('select');Object.entries(BT).forEach(([k,t])=>s.append($('option',{value:k,text:t.name})));s.value=x.type;
      s.addEventListener('change',()=>{const keep={type:s.value};['title','note','width'].forEach(k=>{if(x[k]!=null)keep[k]=x[k];});Object.keys(x).forEach(k=>delete x[k]);Object.assign(x,keep);build();});
      form.append(fld('Kind of block',s));}
    form.append($('div',{class:'hint',text:T.what}));
    T.f.forEach(F=>form.append(widget(x,F)));
    COMMON.forEach(F=>form.append(widget(x,F)));
    const ms=refs(x).ms.map(i=>MX.by[i]).filter(Boolean);
    if(ms.length){const det=$('details',{class:'lbls'}),names=x.labels=x.labels||{};det.open=Object.keys(names).length>0;
      det.append($('summary',{text:'What a measure is called on this block'}));
      ms.forEach(m=>{const e=$('input',{type:'text',value:names[m.id]||'',placeholder:m.short});
        e.addEventListener('input',()=>{if(e.value.trim())names[m.id]=e.value;else delete names[m.id];run();});det.append(fld(m.name,e));});
      form.append(det);}
    run();}
  function draft(){const b=clean(x);if(b.labels&&!Object.keys(b.labels).length)delete b.labels;b.id=b0?b0.id:newId(d,b.type);b.refs=refs(b);b.errs=checkBlock(b);return b;}
  function run(){const b=draft();chk.replaceChildren();
    if(b.errs.length)chk.append($('div',{class:'callout c'},[$('b',{text:'Not valid yet'}),$('ul',{class:'does',style:'margin:5px 0 0'},b.errs.map(e=>$('li',{text:e.text})))]));
    else{chk.append($('div',{class:'ck g'},[$('i',{text:'✓'}),$('span',{text:b.type==='query'?'Everything it reads is set up here. The SQL itself is checked against the last build when it is saved.'
        :'Reads correctly: '+plural(b.refs.ms.length,'measure')+(b.refs.dims.length?' and '+plural(b.refs.dims.length,'dimension'):'')+', all in the catalog and all able to be calculated.'})]));
      if(b0){const lost=b0.refs.ms.filter(i=>!b.refs.ms.includes(i)&&!d.blocks.some(y=>y!==b0&&y.refs.ms.includes(i))).map(i=>MX.by[i]).filter(Boolean),
          add=b.refs.ms.filter(i=>!d.measures.some(m=>m.id===i)).map(i=>MX.by[i]).filter(Boolean);
        if(lost.length||add.length)chk.append($('div',{class:'callout'},[$('b',{text:'Changes what the dashboard reads'}),
          add.length?$('div',{class:'chips',style:'margin-top:6px'},[$('span',{class:'lbl',text:'Added'}),...add.map(m=>mTag(m))]):null,
          lost.length?$('div',{class:'chips',style:'margin-top:6px'},[$('span',{class:'lbl',text:'No longer on it'}),...lost.map(m=>mTag(m))]):null]));}}
    prev.replaceChildren(blockEl(Object.assign({},d,{surface:'cards'}),b,dctx(d),true));}
  const go=$('button',{class:'btn sm pri',type:'button',text:'Validate and save',onclick:()=>{const b=draft();
    if(b.errs.length){res.replaceChildren($('div',{class:'callout c',text:'Not saved: the block is not valid yet. What is missing is listed above.'}));return;}
    if(isNew){d.blocks.push(b);logCh(d,'added block '+b.id+' ('+b.type+')');}
    else{const i=d.blocks.indexOf(b0);d.blocks[i]=b;logCh(d,'changed block '+b.id);}
    reDash();closeDr();OS.tab[d.route]='view';show(d.route);const el=document.getElementById('blk-'+b.id);if(el)el.scrollIntoView({block:'center'});}});
  drawer($('h3',{text:isNew?'Add a block':'Edit block'}),$('div',{class:'sub',text:isNew?'On '+d.name:btitle(b0)+' · block '+b0.id+' on '+d.name}),
    $('div',{class:'edt'},[$('div',{},[sec('Declaration',form),sec('Checked as you type',chk),applied(),
      $('div',{class:'acts',style:'margin:10px 0 0'},[go,$('button',{class:'btn sm',type:'button',text:'Cancel',onclick:closeDr})]),res]),
      $('div',{},[sec('As it would be drawn, with the period and filters now on the page',prev)])]));
  dr.classList.add('wide');build();}
function dashEditor(d){const isNew=!d,x=d?{name:d.name,question:d.question||'',desc:d.desc||'',surface:d.surface,filters:d.filters.slice()}:{name:'',question:'',desc:'',surface:'cards',filters:[]};
  const form=$('div',{class:'form'}),chk=$('div'),res=$('div',{style:'margin-top:10px'}),fld=(l,el)=>{el.id='f-'+Math.random().toString(36).slice(2,8);return $('label',{for:el.id},[l,el]);};
  const inp=(k,ph)=>{const e=$('input',{type:'text',value:x[k],placeholder:ph||null});e.addEventListener('input',()=>{x[k]=e.value;run();});return e;};
  const sf=$('select');[['cards','Cards: each block is its own card'],['sheet','One sheet: the blocks sit together on one panel']].forEach(([v,t])=>sf.append($('option',{value:v,text:t})));sf.value=x.surface;
  sf.addEventListener('change',()=>{x.surface=sf.value;run();});
  const box=$('div',{class:'cks'});MX.dims.forEach(dm=>{const cb=$('input',{type:'checkbox'});cb.checked=x.filters.includes(dm.id);
    cb.addEventListener('change',()=>{if(cb.checked)x.filters.push(dm.id);else x.filters.splice(x.filters.indexOf(dm.id),1);run();});box.append($('label',{},[cb,dm.name]));});
  form.append(fld('Name',inp('name','What people will call it')),fld('The question it answers',inp('question','Is the work turning into cash?')),fld('Description',inp('desc')),
    fld('Drawn as',sf),$('div',{class:'fl'},[$('span',{text:'Can be filtered by'}),box]));
  const idOf=()=>x.name.trim().toLowerCase().replace(/[^a-z0-9]+/g,'_').replace(/^_|_$/g,'');
  const errs=()=>{const E=[],id=idOf();if(!x.name.trim())E.push('It needs a name.');
    else if(isNew&&(DX.by[id]||!id))E.push('There is already a dashboard with the id '+id+'.');
    else if(DX.list.some(y=>y!==d&&y.name.toLowerCase()===x.name.trim().toLowerCase()))E.push('There is already a dashboard called '+x.name.trim()+'.');return E;};
  function run(){const E=errs();chk.replaceChildren();
    if(E.length){chk.append($('div',{class:'callout c'},[$('b',{text:'Not valid yet'}),$('ul',{class:'does',style:'margin:5px 0 0'},E.map(t=>$('li',{text:t})))]));return;}
    const out=[$('div',{class:'ck g'},[$('i',{text:'✓'}),$('span',{text:isNew?'Will be created as '+idOf()+', at the address dashboard-'+slug(idOf())+'. It starts with no blocks.':'The name and the question can change freely: nothing refers to them.'})])];
    if(d){const ms=d.measures,gone=d.filters.filter(f=>!x.filters.includes(f)),add=x.filters.filter(f=>!d.filters.includes(f));
      add.forEach(f=>{const n=ms.filter(m=>!m.dims.includes(f)).length;out.push($('div',{class:'callout'},[$('b',{text:'Filter by '+MX.dim[f].name.toLowerCase()+': '}),
        n?'reaches '+(ms.length-n)+' of the '+plural(ms.length,'measure')+' here. The other '+n+' have no such split and stay unfiltered, which the page says when the filter is used.':'reaches every measure here.']));});
      if(gone.length)out.push($('div',{class:'callout',text:'No longer offered: '+gone.map(f=>MX.dim[f]?MX.dim[f].name:f).join(', ')+'.'}));}
    chk.append($('div',{class:'grid',style:'gap:9px'},out));}
  const go=$('button',{class:'btn sm pri',type:'button',text:'Validate and save',onclick:()=>{if(errs().length){res.replaceChildren($('div',{class:'callout c',text:'Not saved: see above.'}));return;}
    if(isNew){d=mkDash({id:idOf(),name:x.name.trim(),question:x.question.trim(),desc:x.desc.trim(),surface:x.surface,filters:x.filters,local:1,blocks:[]});DX.list.push(d);logCh(d,'created');}
    else{const ch=[];if(d.name!==x.name.trim())ch.push('name: '+d.name+' -> '+x.name.trim());if((d.question||'')!==x.question.trim())ch.push('question changed');if((d.desc||'')!==x.desc.trim())ch.push('description changed');
      if(d.surface!==x.surface)ch.push('drawn as: '+d.surface+' -> '+x.surface);if(d.filters.join()!==x.filters.join())ch.push('filters: '+(d.filters.join(', ')||'none')+' -> '+(x.filters.join(', ')||'none'));
      Object.assign(d,{name:x.name.trim(),question:x.question.trim(),desc:x.desc.trim(),surface:x.surface,filters:x.filters.slice()});if(ch.length)logCh(d,ch.join('; '));}
    reDash();closeDr();OS.tab[d.route]='view';show(d.route);}});
  drawer($('h3',{text:isNew?'Add a dashboard':'Edit dashboard'}),$('div',{class:'sub',text:isNew?'A page of blocks, each reading measures from the catalog':d.name+' · '+d.id}),
    sec('Declaration',form),sec('Checked as you type',chk),applied(),$('div',{class:'acts',style:'margin:10px 0 0'},[go,$('button',{class:'btn sm',type:'button',text:'Cancel',onclick:closeDr})]),res);run();}
function dupDash(d){let n=d.name+' (copy)',id=d.id+'_copy',i=1;while(DX.by[id]){i++;id=d.id+'_copy_'+i;n=d.name+' (copy '+i+')';}
  const c=mkDash({id,name:n,question:d.question,desc:d.desc,surface:d.surface,filters:d.filters,local:1,blocks:d.blocks.map(clean)});
  DX.list.push(c);logCh(c,'created as a copy of '+d.name);reDash();OS.tab[c.route]='view';show(c.route);}
function retireDash(d){actionDrawer({title:'Retire '+d.name,sub:d.id,verb:'Retire',
  extra:sec('Opened from',d.linkedFrom.length?$('div',{class:'chips'},d.linkedFrom.map(dashTag)):note(d.star?'The menu.':'The list of dashboards only.')),
  does:[d.linkedFrom.length?'Cannot be retired while blocks on '+plural(d.linkedFrom.length,'dashboard')+' open it. Those blocks have to be changed first.':'Removes it from the list and the menu. Its declaration stays in the change log and can be restored.',
    plural(d.measures.length,'measure')+' would no longer be on it. Measures are not touched: a measure with no dashboard left is listed as not on a dashboard.',
    d.id===DCFG.home?'It is the dashboard that opens first, so another one has to be chosen.':null,
    d.cfg.pack?'It comes from pack '+d.cfg.pack+', so retiring it is kept as a local change and survives a pack update.':null].filter(Boolean)});}
