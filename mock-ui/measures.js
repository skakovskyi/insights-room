/* Measures: the configurable calculations that sit between the models and the dashboards.
   Everything on these pages has one of four origins, the same rule as the rest of the catalog:
   - configuration: MCFG below is what a pack ships and what someone here has changed. Names, descriptions, formulas.
   - the engine: validation against the real columns of the models and datasets, lineage, and every number.
     The numbers are calculated here in the browser from the definitions, so slicing, roll-up and edit previews are real.
   - the source system and people: reached through the lineage links, shown on the pages of the objects themselves.
   Nothing here is written about a measure after the fact. */
const PACK='Home services 0.3',SUPPORT='Insights Room support';
const MCFG={
  // one topic per part of the business, the same parts the dashboards are laid out in
  topics:[['demand','Demand','Is work coming in, and what does it cost to get?'],['booking','Booking & sales','Is that demand being booked and sold?'],
    ['work','The work','Is the work getting done, and done well?'],['cash','Cash','Is the work turning into cash?'],
    ['profit','Profit','What is left once the work is paid for?'],['customers','Customers','Are customers staying and coming back?'],
    ['team','Team','Is there enough of the team, and is the work landing well?'],['trust','Data health','How far to trust this picture?']],
  dimensions:[
    {id:'trade',name:'Trade',desc:'The kind of work: heating and cooling, or plumbing.',values:'trade',on:{job:'trade',invoice_line:'trade',customer:'job.trade'},how:{customer:'of the first invoiced job'}},
    {id:'line',name:'Service line',desc:'Service, install or membership work.',values:'line',on:{job:'line',invoice_line:'line'}},
    {id:'unit',name:'Business unit',desc:'The branch that did the work.',values:'bu',on:{job:'unit',invoice_line:'job.unit',customer:'job.unit'},how:{customer:'of the first invoiced job'}},
    {id:'channel',name:'Channel',desc:'Where the work came from.',values:'channel',
      on:{job:'channel',invoice_line:'channel',call:'channel',lead:'channel',spend_item:'channel',customer:'job.channel'},
      how:{customer:'of the first invoiced job'},changes:[{at:'2026-09-22T16:44',by:SUPPORT,what:'mapped onto customer as job.channel'}]},
    {id:'job_type',name:'Job type',desc:'The job type after aliases are applied.',values:'jobtype',on:{job:'job_type',invoice_line:'job_type'}},
    {id:'technician',name:'Technician',desc:'The technician the work is credited to.',values:'tech',on:{job:'lead_technician',invoice_line:'technician'}},
    {id:'work_kind',name:'Kind of work',desc:'Service and repair, maintenance, replacement or commercial. Commercial is a kind of customer, so it overrides the job type.',
      values:'engine',on:{job:'work_kind',invoice_line:'work_kind'}}],
  measures:[
    // ---- demand
    {id:'calls',name:'Inbound calls',topic:'demand',unit:'count',better:'higher',desc:'Inbound calls on tracked numbers.',
      source:'call',expr:'count()',time:'started',sem:'flow',grain:'day',dims:['channel']},
    {id:'answered_calls',name:'Answered calls',topic:'demand',unit:'count',better:'higher',desc:'Inbound calls a person picked up.',
      source:'call',expr:"count() where answer_status = 'answered'",time:'started',sem:'flow',grain:'day',dims:['channel']},
    {id:'missed_calls',name:'Missed calls',topic:'demand',unit:'count',better:'lower',desc:'Inbound calls that went to voicemail or rang out.',
      source:'call',expr:"count() where answer_status != 'answered'",time:'started',sem:'flow',grain:'day',dims:['channel']},
    {id:'marketing_spend',name:'Marketing spend',topic:'demand',unit:'money',star:1,desc:'What was paid to channels that charge by the day or by the lead.',
      source:'spend_item',expr:'sum(spend)',time:'period',sem:'flow',grain:'day',dims:['channel']},
    {id:'marketing_share_of_revenue',name:'Marketing as % of revenue',topic:'demand',unit:'pct',desc:'Marketing spend for every dollar of revenue.',formula:'marketing_spend / revenue'},
    {id:'paid_channel_jobs',name:'Jobs from paid channels',topic:'demand',unit:'count',better:'higher',desc:'Completed jobs that came from a channel the business pays for.',
      source:'job',expr:"count() where status = 'Completed' and channel in ('Google Ads', 'Local Services', 'Angi', 'Offline print')",time:'date',sem:'flow',grain:'day',dims:['trade','line','unit','channel','job_type','technician','work_kind']},
    {id:'cost_per_booked_job',name:'Cost per booked job',topic:'demand',unit:'money',better:'lower',desc:'Marketing spend for each completed job from a paid channel.',formula:'marketing_spend / paid_channel_jobs',
      changes:[{at:'2026-11-03T09:12',by:SUPPORT,what:'formula: marketing_spend / completed_jobs -> marketing_spend / paid_channel_jobs'}]},
    {id:'new_customers',name:'New customers',topic:'demand',unit:'count',better:'higher',desc:'Households invoiced for the first time.',
      source:'customer',expr:'count()',time:'first_seen',sem:'flow',grain:'day',dims:['trade','unit','channel']},
    {id:'acquisition_cost',name:'Acquisition cost per new customer',topic:'demand',unit:'money',better:'lower',desc:'Marketing spend for each new customer.',formula:'marketing_spend / new_customers'},
    {id:'purchased_leads',name:'Purchased leads',topic:'demand',unit:'count',desc:'Leads that were paid for one at a time.',
      source:'lead',expr:"count() where kind = 'Purchased lead'",time:'at',sem:'flow',grain:'day',dims:['channel']},
    {id:'uncontacted_leads',name:'Purchased leads never contacted',topic:'demand',unit:'count',better:'lower',desc:'Paid leads nobody called back.',
      source:'lead',expr:"count() where kind = 'Purchased lead' and not contacted",time:'at',sem:'flow',grain:'day',dims:['channel']},
    {id:'leads',name:'Leads',topic:'demand',unit:'count',local:1,desc:'Inbound calls and purchased leads together.',formula:'calls + purchased_leads',
      changes:[{at:'2026-10-14T11:02',by:SUPPORT,what:'created'}]},
    {id:'cost_per_lead',name:'Cost per lead',topic:'demand',unit:'money',better:'lower',local:1,desc:'Tracked spend for each call or purchased lead.',formula:'marketing_spend / leads',
      changes:[{at:'2026-10-14T11:04',by:SUPPORT,what:'created'}]},
    {id:'revenue_per_marketing_dollar',name:'Revenue per marketing dollar',topic:'demand',unit:'num',better:'higher',desc:'Invoiced revenue for each dollar of tracked spend.',formula:'revenue / marketing_spend'},
    // ---- booking and sales
    {id:'missed_call_rate',name:'Missed-call rate',topic:'booking',unit:'pct',better:'lower',desc:'Share of inbound calls nobody answered.',formula:'missed_calls / calls'},
    {id:'answer_rate',name:'Answer rate',topic:'booking',unit:'pct',better:'higher',desc:'Share of inbound calls that were answered.',formula:'answered_calls / calls'},
    {id:'booked_calls',name:'Calls booked',topic:'booking',unit:'count',better:'higher',desc:'Calls tagged as having booked an appointment.',
      source:'call',expr:'count() where booked_tag',time:'started',sem:'flow',grain:'day',dims:['channel']},
    {id:'booked_call_rate',name:'Booked-call rate',topic:'booking',unit:'pct',better:'higher',star:1,desc:'Share of answered calls that booked an appointment.',formula:'booked_calls / answered_calls',
      changes:[{at:'2026-09-22T16:52',by:SUPPORT,what:'formula: booked_calls / calls -> booked_calls / answered_calls'}]},
    {id:'uncontacted_lead_share',name:'Bought leads never contacted',topic:'booking',unit:'pct',better:'lower',desc:'Paid leads nobody called back, against all paid leads.',formula:'uncontacted_leads / purchased_leads'},
    {id:'estimates_presented',name:'Estimates presented',topic:'booking',unit:'count',desc:'Estimates created, by the day they were created.',
      source:'servicetitan.estimates',expr:'count()',time:'createdOn',sem:'flow',grain:'day',dims:[]},
    {id:'estimates_sold',name:'Estimates sold',topic:'booking',unit:'count',better:'higher',desc:'Estimates the customer accepted, by the day they decided.',
      source:'servicetitan.estimates',expr:"count() where status.name = 'Sold'",time:'decidedOn',sem:'flow',grain:'day',dims:[],
      changes:[{at:'2026-11-03T09:20',by:SUPPORT,what:'time_field: createdOn -> decidedOn'}]},
    {id:'estimates_dismissed',name:'Estimates dismissed',topic:'booking',unit:'count',better:'lower',desc:'Estimates the customer turned down, by the day they decided.',
      source:'servicetitan.estimates',expr:"count() where status.name = 'Dismissed'",time:'decidedOn',sem:'flow',grain:'day',dims:[]},
    {id:'estimate_value_sold',name:'Value of estimates sold',topic:'booking',unit:'money',better:'higher',desc:'Subtotal of accepted estimates.',
      source:'servicetitan.estimates',expr:"sum(subtotal) where status.name = 'Sold'",time:'decidedOn',sem:'flow',grain:'day',dims:[]},
    {id:'close_rate',name:'Replacement close rate',topic:'booking',unit:'pct',better:'higher',desc:'Estimates sold against estimates decided in the period. Estimates still open have no outcome yet.',
      formula:'estimates_sold / (estimates_sold + estimates_dismissed)'},
    {id:'replacement_revenue',name:'Replacement revenue',topic:'booking',unit:'money',better:'higher',desc:'Revenue on replacement jobs that were billed.',
      source:'invoice_line',expr:"sum(revenue) where work_kind = 'Replacement' and revenue > 0",time:'date',sem:'flow',grain:'day',dims:['trade','line','unit','channel','job_type','technician','work_kind']},
    {id:'replacement_jobs',name:'Replacement jobs billed',topic:'booking',unit:'count',better:'higher',desc:'Replacement jobs with something billed.',
      source:'invoice_line',expr:"count_distinct(job_id) where work_kind = 'Replacement' and revenue > 0",time:'date',sem:'flow',grain:'day',dims:['trade','line','unit','channel','job_type','technician','work_kind']},
    {id:'average_replacement_sale',name:'Average replacement sale',topic:'booking',unit:'money',better:'higher',desc:'Revenue per replacement job.',formula:'replacement_revenue / replacement_jobs'},
    // ---- the work
    {id:'completed_jobs',name:'Jobs completed',topic:'work',unit:'count',better:'higher',star:1,desc:'Jobs marked completed.',
      source:'job',expr:"count() where status = 'Completed'",time:'date',sem:'flow',grain:'day',dims:['trade','line','unit','channel','job_type','technician','work_kind']},
    {id:'service_revenue',name:'Service revenue',topic:'work',unit:'money',better:'higher',desc:'Revenue on service and repair jobs that were billed. Callbacks are left out.',
      source:'invoice_line',expr:"sum(revenue) where work_kind = 'Service & repair' and job_type != 'Warranty Callback' and revenue > 0",time:'date',sem:'flow',grain:'day',dims:['trade','line','unit','channel','job_type','technician','work_kind']},
    {id:'service_jobs',name:'Service jobs billed',topic:'work',unit:'count',better:'higher',desc:'Service and repair jobs with something billed. Callbacks are left out.',
      source:'invoice_line',expr:"count_distinct(job_id) where work_kind = 'Service & repair' and job_type != 'Warranty Callback' and revenue > 0",time:'date',sem:'flow',grain:'day',dims:['trade','line','unit','channel','job_type','technician','work_kind']},
    {id:'average_service_ticket',name:'Average service ticket',topic:'work',unit:'money',better:'higher',star:1,desc:'Revenue per billed service and repair job.',formula:'service_revenue / service_jobs'},
    {id:'average_ticket',name:'Revenue per job',topic:'work',unit:'money',better:'higher',desc:'Revenue per completed job, every kind of work together.',formula:'revenue / completed_jobs'},
    {id:'callbacks',name:'Callbacks',topic:'work',unit:'count',better:'lower',desc:'Completed jobs that were a return visit under warranty.',
      source:'job',expr:"count() where status = 'Completed' and job_type = 'Warranty Callback'",time:'date',sem:'flow',grain:'day',dims:['trade','line','unit','channel','job_type','technician','work_kind']},
    {id:'non_callback_jobs',name:'Jobs that were not a callback',topic:'work',unit:'count',desc:'Completed jobs other than warranty callbacks: the visits that could have gone wrong.',
      source:'job',expr:"count() where status = 'Completed' and job_type != 'Warranty Callback'",time:'date',sem:'flow',grain:'day',dims:['trade','line','unit','channel','job_type','technician','work_kind']},
    {id:'jobs_causing_callback',name:'Jobs that led to a callback',topic:'work',unit:'count',better:'lower',desc:'Jobs followed by a warranty callback at the same address within 30 days. Counted on the job that failed, by its date.',
      source:'job',expr:"count() where status = 'Completed' and job_type != 'Warranty Callback' and caused_callback",time:'date',sem:'flow',grain:'day',dims:['trade','line','unit','channel','job_type','technician','work_kind']},
    {id:'callback_rate',name:'Callback rate, 30-day',topic:'work',unit:'pct',decimals:2,better:'lower',desc:'Share of jobs that led to a callback within 30 days.',formula:'jobs_causing_callback / non_callback_jobs',
      changes:[{at:'2026-11-03T09:31',by:SUPPORT,what:'formula: callbacks / completed_jobs -> jobs_causing_callback / non_callback_jobs'}]},
    {id:'drive_time',name:'Drive time',topic:'work',unit:'count',better:'lower',desc:'Minutes technicians spent driving between jobs.',
      source:'telematics.trips',expr:'sum(drive_minutes)',time:'started_at',sem:'flow',grain:'day',dims:['technician']},
    // ---- cash
    {id:'revenue',name:'Revenue invoiced',topic:'cash',unit:'money',better:'higher',star:1,desc:'What was invoiced for completed work, before tax.',
      source:'invoice_line',expr:'sum(revenue)',time:'date',sem:'flow',grain:'day',dims:['trade','line','unit','channel','job_type','technician','work_kind']},
    {id:'invoiced',name:'Invoiced, with tax',topic:'cash',unit:'money',desc:'Invoice totals including tax, by invoice date.',
      source:'servicetitan.invoices',expr:'sum(total)',time:'invoiceDate',sem:'flow',grain:'month',dims:[]},
    {id:'collected',name:'Cash collected',topic:'cash',unit:'money',better:'higher',desc:'Payments received, by the day they were paid.',
      source:'servicetitan.payments',expr:'sum(total)',time:'paidOn',sem:'flow',grain:'month',dims:[]},
    {id:'collection_rate',name:'Collected vs invoiced',topic:'cash',unit:'pct',better:'higher',desc:'Payments received for every dollar invoiced in the same months.',formula:'collected / invoiced'},
    {id:'days_sales_outstanding',name:'Days sales outstanding',topic:'cash',unit:'days',better:'lower',desc:'How many days of billing are still unpaid at the end of the month.',
      source:'servicetitan.invoices',reads:['servicetitan.invoices','servicetitan.payment_applications'],time:'invoiceDate',sem:'stock',grain:'month',dims:[],
      sql:"select  m.month_end                                        as period,\n        sum(i.total - coalesce(p.applied, 0))\n          / (sum(i.total) filter (where i.invoiceDate > m.month_end - 90) / 90)  as value\nfrom    month_ends m\njoin    servicetitan.invoices i on i.invoiceDate <= m.month_end\nleft join (select invoiceId, sum(amount) as applied, max(appliedOn) as last_on\n           from servicetitan.payment_applications group by 1) p\n       on p.invoiceId = i.id and p.last_on <= m.month_end\ngroup by 1"},
    {id:'open_receivables',name:'Open receivables',topic:'cash',unit:'money',better:'lower',desc:'What customers still owe at the end of the month.',
      source:'servicetitan.invoices',reads:['servicetitan.invoices','servicetitan.payment_applications'],time:'invoiceDate',sem:'stock',grain:'month',dims:[],
      sql:"select  m.month_end                                as period,\n        sum(i.total - coalesce(p.applied, 0))       as value\nfrom    month_ends m\njoin    servicetitan.invoices i on i.invoiceDate <= m.month_end\nleft join (select invoiceId, sum(amount) filter (where appliedOn <= m.month_end) as applied\n           from servicetitan.payment_applications group by 1) p on p.invoiceId = i.id\ngroup by 1"},
    {id:'open_payables',name:'Open payables',topic:'cash',unit:'money',desc:'Supplier bills not yet paid at the end of the month.',
      source:'servicetitan.vendor_bills',reads:['servicetitan.vendor_bills'],time:'billDate',sem:'stock',grain:'month',dims:[],
      sql:"select  m.month_end       as period,\n        sum(b.amount)     as value\nfrom    month_ends m\njoin    servicetitan.vendor_bills b\n  on    b.billDate <= m.month_end\n and    (b.paidOn is null or b.paidOn > m.month_end)\ngroup by 1"},
    {id:'days_payable_outstanding',name:'Days payable outstanding',topic:'cash',unit:'days',desc:'How many days of supplier bills are still unpaid at the end of the month.',
      source:'servicetitan.vendor_bills',reads:['servicetitan.vendor_bills'],time:'billDate',sem:'stock',grain:'month',dims:[],
      sql:"select  m.month_end                                        as period,\n        sum(b.amount) filter (where b.paidOn is null or b.paidOn > m.month_end)\n          / (sum(b.amount) filter (where b.billDate > m.month_end - 90) / 90)  as value\nfrom    month_ends m\njoin    servicetitan.vendor_bills b on b.billDate <= m.month_end\ngroup by 1"},
    {id:'cash_conversion_cycle',name:'Cash conversion cycle',topic:'cash',unit:'days',better:'lower',desc:'Days to get paid less days taken to pay suppliers. Negative means customers pay before suppliers are paid.',
      formula:'days_sales_outstanding - days_payable_outstanding'},
    // ---- profit
    {id:'qb_revenue',name:'Revenue in the ledger',topic:'profit',unit:'money',better:'higher',desc:'Income as the books have it.',
      source:'ledger_entry',expr:"sum(amount) where section = 'Income'",time:'date',sem:'flow',grain:'month',dims:[]},
    {id:'cost_of_goods_sold',name:'Cost of goods sold',topic:'profit',unit:'money',better:'lower',desc:'Direct costs as the books have them.',
      source:'ledger_entry',expr:"sum(amount) where section = 'Cost of goods sold'",time:'date',sem:'flow',grain:'month',dims:[]},
    {id:'operating_expenses',name:'Overhead',topic:'profit',unit:'money',better:'lower',desc:'Operating expenses as the books have them.',
      source:'ledger_entry',expr:"sum(amount) where section = 'Expense'",time:'date',sem:'flow',grain:'month',dims:[]},
    {id:'gross_profit',name:'Gross profit',topic:'profit',unit:'money',better:'higher',desc:'Ledger revenue left after direct costs.',formula:'qb_revenue - cost_of_goods_sold'},
    {id:'gross_margin',name:'Gross margin',topic:'profit',unit:'pct',better:'higher',star:1,desc:'Share of ledger revenue left after direct costs.',formula:'(qb_revenue - cost_of_goods_sold) / qb_revenue',
      changes:[{at:'2026-11-03T09:40',by:SUPPORT,what:'formula: (revenue - direct_cost) / revenue -> (qb_revenue - cost_of_goods_sold) / qb_revenue'}]},
    {id:'overhead_share',name:'Overhead as % of revenue',topic:'profit',unit:'pct',better:'lower',desc:'Operating expenses for every dollar of ledger revenue.',formula:'operating_expenses / qb_revenue'},
    {id:'net_profit',name:'Net profit',topic:'profit',unit:'money',better:'higher',desc:'What is left after direct costs and overhead.',formula:'qb_revenue - cost_of_goods_sold - operating_expenses'},
    {id:'net_margin',name:'Net margin',topic:'profit',unit:'pct',better:'higher',star:1,desc:'Net profit as a share of revenue in the books.',formula:'net_profit / qb_revenue'},
    {id:'direct_cost',name:'Job cost from the price book',topic:'profit',unit:'money',better:'lower',desc:'Materials and equipment recorded against invoice lines. Labour is not in it.',
      source:'invoice_line',expr:'sum(cost)',time:'date',sem:'flow',grain:'day',dims:['trade','line','unit','channel','job_type','technician','work_kind']},
    {id:'job_margin',name:'Margin from job costing',topic:'profit',unit:'pct',better:'higher',desc:'Share of invoiced revenue left after price-book cost. Reads above the ledger margin because labour is not in it.',
      formula:'(revenue - direct_cost) / revenue',changes:[{at:'2026-11-03T09:41',by:SUPPORT,what:'created from the former definition of gross_margin'}]},
    // ---- customers
    {id:'active_memberships',name:'Active agreements',topic:'customers',unit:'count',better:'higher',star:1,desc:'Agreements in force.',
      source:'membership',expr:"count() where status = 'Active'",time:'status_since',sem:'stock',grain:'day',dims:[]},
    {id:'memberships_started',name:'Agreements started',topic:'customers',unit:'count',better:'higher',desc:'New agreements, not counting renewals.',
      source:'servicetitan.membership_status_changes',expr:"count() where eventType = 'New Sale'",time:'statusChangeAsOf',sem:'flow',grain:'day',dims:[]},
    {id:'membership_cancellations',name:'Agreements cancelled',topic:'customers',unit:'count',better:'lower',desc:'Agreements cancelled before their term ended.',
      source:'servicetitan.membership_status_changes',expr:"count() where eventType = 'Cancellation'",time:'statusChangeAsOf',sem:'flow',grain:'day',dims:[]},
    {id:'agreements_due',name:'Agreements that came due',topic:'customers',unit:'count',desc:'Agreements whose term ended in the period.',
      source:'servicetitan.membership_status_changes',expr:"count() where toStatus = 'Expired'",time:'statusChangeAsOf',sem:'flow',grain:'day',dims:[]},
    {id:'agreements_renewed',name:'Agreements renewed',topic:'customers',unit:'count',better:'higher',desc:'Agreements that came due and were renewed.',
      source:'servicetitan.membership_status_changes',expr:"count() where toStatus = 'Expired' and eventType = 'Renewal'",time:'statusChangeAsOf',sem:'flow',grain:'day',dims:[]},
    {id:'renewal_rate',name:'Agreement renewal rate',topic:'customers',unit:'pct',better:'higher',desc:'Share of agreements that came due in the period and were renewed.',formula:'agreements_renewed / agreements_due'},
    {id:'service_visits',name:'Service and maintenance visits',topic:'customers',unit:'count',desc:'Completed service, repair and maintenance jobs: the visits where a technician can sell an agreement or spot a replacement. Callbacks are left out.',
      source:'job',expr:"count() where status = 'Completed' and work_kind in ('Service & repair', 'Maintenance') and job_type != 'Warranty Callback'",time:'date',sem:'flow',grain:'day',dims:['trade','line','unit','channel','job_type','technician','work_kind']},
    {id:'agreements_sold_on_visits',name:'Visits that sold an agreement',topic:'customers',unit:'count',better:'higher',desc:'Service and maintenance visits whose invoice carries a membership agreement.',
      source:'invoice_line',expr:"count_distinct(job_id) where sku = 'MEM-AGR' and work_kind in ('Service & repair', 'Maintenance') and job_type != 'Warranty Callback'",time:'date',sem:'flow',grain:'day',dims:['trade','line','unit','channel','job_type','technician','work_kind']},
    {id:'agreement_attach_rate',name:'Agreements sold on visits',topic:'customers',unit:'pct',better:'higher',desc:'Share of service and maintenance visits that sold an agreement.',formula:'agreements_sold_on_visits / service_visits'},
    {id:'replacement_leads_set',name:'Visits that set a replacement lead',topic:'customers',unit:'count',better:'higher',desc:'Service and maintenance visits followed by a replacement estimate at the same address within 30 days.',
      source:'job',expr:"count() where status = 'Completed' and work_kind in ('Service & repair', 'Maintenance') and job_type != 'Warranty Callback' and set_replacement_lead",time:'date',sem:'flow',grain:'day',dims:['trade','line','unit','channel','job_type','technician','work_kind']},
    {id:'tech_lead_rate',name:'Replacement leads set by techs',topic:'customers',unit:'pct',better:'higher',desc:'Share of service and maintenance visits that set a replacement lead.',formula:'replacement_leads_set / service_visits'},
    {id:'returning_revenue',name:'Revenue from returning customers, amount',topic:'customers',unit:'money',better:'higher',desc:'Revenue on jobs other than a household’s first invoiced job.',
      source:'invoice_line',expr:'sum(revenue) where not first_job',time:'date',sem:'flow',grain:'day',dims:['trade','line','unit','channel','job_type','technician','work_kind']},
    {id:'first_job_revenue',name:'Revenue from new customers, amount',topic:'customers',unit:'money',better:'higher',desc:'Revenue on each household’s first invoiced job.',
      source:'invoice_line',expr:'sum(revenue) where first_job',time:'date',sem:'flow',grain:'day',dims:['trade','line','unit','channel','job_type','technician','work_kind']},
    {id:'returning_revenue_share',name:'Revenue from returning customers',topic:'customers',unit:'pct',better:'higher',desc:'Share of revenue that came from customers who had been invoiced before.',formula:'returning_revenue / revenue'},
    {id:'cancellation_rate',name:'Agreement cancellation rate',topic:'customers',unit:'pct',better:'lower',desc:'Cancellations in the period against agreements in force at its end.',formula:'membership_cancellations / active_memberships'},
    // ---- team
    {id:'technicians_working',name:'Technicians working',topic:'team',unit:'count',desc:'Technicians credited with at least one job in the period.',
      source:'invoice_line',expr:'count_distinct(technician)',time:'date',sem:'flow',grain:'day',dims:['trade','line','unit','channel','job_type','work_kind']},
    {id:'revenue_per_technician',name:'Revenue per technician',topic:'team',unit:'money',better:'higher',desc:'Revenue for each technician who worked in the period, scaled to a year so that periods of different length compare.',
      formula:'revenue / technicians_working / days * 365',changes:[{at:'2026-11-03T09:48',by:SUPPORT,what:'formula: revenue / technicians_working -> revenue / technicians_working / days * 365'}]},
    {id:'jobs_with_technician',name:'Jobs with a technician',topic:'team',unit:'count',desc:'Completed jobs that have a lead technician.',
      source:'job',expr:"count() where status = 'Completed' and lead_technician is not empty",time:'date',sem:'flow',grain:'day',dims:['trade','line','unit','channel','job_type','technician','work_kind']},
    {id:'technician_days',name:'Technician days worked',topic:'team',unit:'count',desc:'Days on which a technician completed at least one job, added up over technicians.',
      source:'job',expr:"count_distinct(lead_technician, date) where status = 'Completed'",time:'date',sem:'flow',grain:'day',dims:['trade','line','unit','channel','job_type','technician','work_kind']},
    {id:'jobs_per_technician_day',name:'Jobs per technician per day',topic:'team',unit:'num',desc:'Completed jobs for each day a technician worked.',formula:'jobs_with_technician / technician_days'},
    // ---- data health
    {id:'unattributed_jobs',name:'Unattributed jobs',topic:'trust',unit:'count',better:'lower',desc:'Completed jobs with no known channel.',
      source:'job',expr:"count() where status = 'Completed' and channel = 'Unattributed'",time:'date',sem:'flow',grain:'day',dims:['trade','line','unit','job_type','technician','work_kind']},
    {id:'unattributed_job_share',name:'Unattributed job share',topic:'trust',unit:'pct',better:'lower',local:1,desc:'Share of completed jobs with no known channel.',formula:'unattributed_jobs / completed_jobs',
      changes:[{at:'2026-10-06T10:20',by:SUPPORT,what:'created'}]},
    {id:'jobs_without_technician',name:'Completed jobs with no technician',topic:'trust',unit:'count',better:'lower',local:1,desc:'Completed jobs where nobody is assigned.',
      source:'job',expr:"count() where status = 'Completed' and lead_technician is empty",time:'date',sem:'flow',grain:'day',dims:['trade','line','unit','channel','job_type','work_kind'],
      changes:[{at:'2026-10-06T10:31',by:SUPPORT,what:'created'}]},
    {id:'books_variance',name:'Field system against the ledger',topic:'trust',unit:'pct',desc:'How far revenue in ServiceTitan is from income in the books.',formula:'(revenue - qb_revenue) / revenue'},
    // ---- shipped by the pack, with nothing here to calculate them on
    {id:'disputed_leads',name:'Leads disputed',topic:'demand',unit:'count',desc:'Local Services leads the business asked to be credited for.',
      source:'google_lsa.leads',expr:'count() where dispute_status is not empty',time:'local_services_lead.creation_date_time',sem:'flow',grain:'day',dims:[]},
    {id:'approved_disputes',name:'Disputes approved',topic:'demand',unit:'count',better:'higher',desc:'Disputed leads that were credited.',
      source:'google_lsa.leads',expr:"count() where dispute_status = 'approved'",time:'local_services_lead.creation_date_time',sem:'flow',grain:'day',dims:[]},
    {id:'dispute_approval_rate',name:'Dispute approval rate',topic:'demand',unit:'pct',better:'higher',desc:'Share of disputed leads that were credited.',formula:'approved_disputes / disputed_leads'}],
  /* What the pack says about a measure, for the people who read it: a short name for tight places, how often it is
     reviewed and who watches it, what it is, why it matters, what moves it, and what published figures say.
     Published bands are in the measure's own unit as it is shown (a percentage as 42, not 0.42). */
  about:{
    calls:{review:'daily',owner:'CSR lead',
      what:'Every phone call that reached the business, from any source.',why:'Most residential work starts with a phone call. Fewer calls than in the same weeks last year means less work next week.',moves:'Weather first, then marketing spend, reviews and the season. Compare against the same weeks last year, never last month: this trade is seasonal.',
      ref:{kind:'none',text:'No useful industry figure: call volume depends on market size. Your own last year is the reference.'}},
    marketing_share_of_revenue:{short:'Marketing % of revenue',review:'monthly',owner:'Owner',
      what:'Tracked advertising spend (Google Ads, Local Services, Angi, print) divided by job revenue.',why:'It is the price of growth. Too low and demand dries up next season; too high and it eats the margin.',moves:'Bidding and budgets, seasonality of revenue, and how much work comes back without marketing (see Keep).',
      ref:{kind:'mixed',text:'Average contractor spends about 6% (ACCA/Farmington 2025). Growing firms spend 8–12%, fast growth 12–15% (WebFX, Pipeline). Firms spending 12%+ netted about 9% versus 5% — a correlation, not proof.',bands:[{lo:5,hi:7,k:'typ',lab:'Average ~6%'},{lo:8,hi:12,k:'top',lab:'Growing firms 8–12%'}]},
      note:'Only spend that arrives in an ad platform export. Sponsorships, wraps and staff time are not in it.'},
    cost_per_booked_job:{review:'monthly',owner:'Marketing',
      what:'Ad spend divided by completed jobs from paid channels.',why:'Cost per lead flatters channels that send junk. What matters is what it costs to put a job on the board.',moves:'Lead quality by channel, how fast the office calls back, and booking rate (next station).',
      ref:{kind:'vendor',text:'Leads cost $30–$90 each and 25–40% of them close (Contractor Magazine, Aug 2026). Local Services Ads run about $116 per booked job. Measure by booked job, not by lead.'},
      note:'Calls are matched to jobs by phone number within a time window; there is no shared key.'},
    new_customers:{review:'monthly',owner:'Owner',
      what:'Customers invoiced for the first time in the period.',why:'Growth needs new customers as well as repeat work. Fewer new customers today means a smaller base to come back later.',moves:'Marketing spend and channel mix, reviews, and how many calls the office books.',
      ref:{kind:'none',text:'No size-free benchmark. Your own last year is the reference.'}},
    acquisition_cost:{review:'monthly',owner:'Marketing',
      what:'Tracked ad spend divided by new customers.',why:'Cost per booked job counts repeat work too. This is what growth actually costs: spend over customers you did not have before.',moves:'Channel mix, lead quality, booking rate, and how much work the existing base already brings in.',
      ref:{kind:'none',text:'No reliable published figure for home services.'},
      note:'All tracked spend is set against new customers; spend that brought repeat work is not separated out.'},
    missed_call_rate:{short:'Missed calls',review:'daily',owner:'CSR lead',
      what:'Share of inbound calls nobody answered, including those that went to voicemail.',why:'A missed call is a lead already paid for. Most callers with a broken system ring the next contractor.',moves:'Staffing at peak hours, after-hours cover (answering service or AI agent), and call spikes on hot or cold days.',
      ref:{kind:'mixed',text:'Home-service businesses miss about 27% of inbound calls (Invoca, cited by ServiceTitan); 10–14% of calls come after hours. Guides set under 10% as the working target.',bands:[{lo:14,hi:27,k:'typ',lab:'Industry misses 14–27%'},{lo:0,hi:10,k:'top',lab:'Target under 10%'}]}},
    booked_call_rate:{short:'Calls booked',review:'daily',owner:'CSR lead',
      what:'Answered calls that ended with an appointment on the board.',why:'The single largest lever in the business. Typical shops book under half the calls they pay for; the top quarter book twice that.',moves:'CSR scripts and coaching, call recording, how fast an open slot can be offered, and whether price is quoted on the phone.',
      ref:{kind:'measured',text:'ServiceTitan customer data, 2025–26: typical shops book about 42% (South median 35%); the top quartile median is 81%. Their stated target of 90%+ is a vendor goal, not a measured figure.',bands:[{lo:35,hi:45,k:'typ',lab:'Typical ~42%'},{lo:60,hi:81,k:'top',lab:'Top quartile 60–81%'}]},
      note:'Counts calls tagged ‘Booked Appointment’. CSRs skip the tag on some booked calls, so this reads low.'},
    booked_calls:{review:'daily',owner:'CSR lead',
      what:'Calls that ended with an appointment on the board: the work that flows from the office to the technicians.',why:'This is the volume the rest of the business runs on. It falls when calls fall or when the office books fewer of them.',moves:'Inbound calls times the booked-call rate.',
      ref:{kind:'none',text:'No size-free benchmark. Your own last year is the reference.'},
      note:'Counts calls tagged ‘Booked Appointment’, so it undercounts booked work.'},
    uncontacted_lead_share:{short:'Bought leads never called',review:'daily',owner:'CSR lead',
      what:'Leads bought from Local Services and Angi that nobody called back.',why:'Each one is money spent with no chance of a return. It is the cheapest leak to close.',moves:'Whether purchased leads land in the same queue the CSRs work, and response time in the first five minutes.',
      ref:{kind:'none',text:'No published figure. The right number is zero.'}},
    close_rate:{review:'weekly',owner:'Sales manager',
      what:'Replacement estimates sold, out of those decided in the period. Open estimates are left out.',why:'Replacements are few but large: one sale is worth thirty service calls.',moves:'Four or more good-better-best options (+10 points), financing on every quote (49% close versus 38% without), and leads set by technicians, which close at 75–85%.',
      ref:{kind:'mixed',text:'About 43% on average (45% residential, 38% commercial; ACHR News survey). Top comfort advisors close 60–70% (vendor figures).',bands:[{lo:38,hi:45,k:'typ',lab:'Typical ~43%'},{lo:60,hi:70,k:'top',lab:'Top advisors 60–70%'}]}},
    average_replacement_sale:{short:'Avg replacement sale',review:'weekly',owner:'Sales manager',
      what:'Revenue per completed replacement or install job.',why:'With few sales, the size of each one drives install revenue as much as the count does.',moves:'Equipment tier mix, add-ons (ducts, IAQ, thermostats), and whether price books kept up with 2025–26 equipment and tariff increases.',
      ref:{kind:'measured',text:'$17,040 national average residential replacement invoice in 2025 (ServiceTitan invoice data).',bands:[{lo:17040,hi:17040,k:'typ',lab:'National average $17,040'}]},
      note:'Includes plumbing replacements (water heaters, repipes) unless Trade is set to HVAC, so it reads below an HVAC-only figure.'},
    completed_jobs:{review:'daily',owner:'Operations',
      what:'Every job marked completed, across all four engines.',why:'Volume of delivered work: the bridge between booked demand and revenue.',moves:'Bookings, technician count, cancellations and the weather.',
      ref:{kind:'none',text:'No industry figure: depends on size. Your own last year is the reference.'}},
    average_service_ticket:{short:'Avg service ticket',review:'weekly',owner:'Service manager',
      what:'Revenue per paid service or repair visit. Warranty callbacks and $0 visits are left out.',why:'With volume capped by technicians, ticket size is how a service department grows revenue without more trucks.',moves:'Flat-rate price book updates, presenting options on every call, and technician training. New hires run lower tickets for months.',
      ref:{kind:'mixed',text:'$422 national average service ticket (ACCA/Farmington 2025). ServiceTitan sets ≥$375 as a target and ≥$175 for tune-ups.',bands:[{lo:422,hi:422,k:'typ',lab:'National average $422'},{lo:375,hi:null,k:'top',lab:'Target ≥$375'}]},
      note:'Includes plumbing service unless Trade is set to HVAC.'},
    callback_rate:{short:'Callbacks, 30-day',review:'weekly',owner:'Service manager',
      what:'Jobs that needed a return visit to the same address within 30 days, credited to the job that failed.',why:'A callback is unpaid work that takes a slot from paid work, and a customer who starts to doubt you.',moves:'Checklists, install quality checks, training, and rushing in peak season.',
      ref:{kind:'vendor',text:'Typical 3–5% (Simpro, FieldEdge); one vendor puts the median at 8–12%. Under 2% is called elite; ServiceTitan targets 1%.',bands:[{lo:3,hi:5,k:'typ',lab:'Typical 3–5%'},{lo:0,hi:2,k:'top',lab:'Elite under 2%'}]},
      note:'Derived: the source system records the return visit, not which job caused it. Linked by address and date.'},
    revenue:{review:'daily',owner:'GM',
      what:'Revenue on completed jobs, from the field system’s invoices.',why:'The top line. Read it against last year, because the season moves it more than anything you do.',moves:'Jobs completed times average ticket — the drawer splits any change between the two.',
      ref:{kind:'none',text:'Your own last year is the reference.'}},
    collection_rate:{short:'Collected / invoiced',review:'monthly',owner:'Controller',
      what:'Cash received in whole months, against what was invoiced in them.',why:'Profit you have not collected cannot pay wages. Persistently under 100% means receivables are building.',moves:'Collecting at the door, deposits on installs, and the share of commercial work on payment terms.',
      ref:{kind:'none',text:'No published figure; over a year it should sit close to 100%.'},
      note:'From payments and invoices, which carry no channel key: the channel filter does not reach this number.'},
    collected:{review:'monthly',owner:'Controller',
      what:'Payments received against invoices, in whole months.',why:'Cash, not revenue, pays wages and suppliers.',moves:'Revenue invoiced, collection at the door, and customers on payment terms.',
      ref:{kind:'none',text:'Your own last year is the reference.'},
      note:'Whole months only; carries no channel key, so the channel filter does not reach it.'},
    days_sales_outstanding:{short:'Days to get paid',review:'monthly',owner:'Controller',
      what:'How many days of revenue are sitting unpaid, on a trailing 90-day basis, at the latest month end.',why:'Peak-season revenue has to fund the slow months. Cash stuck in receivables cannot.',moves:'Collecting on site, multiple payment methods, and commercial customers on 30–60 day terms.',
      ref:{kind:'vendor',text:'30–45 days is typical for service-heavy shops; project-heavy shops run 75–95 and trades average about 56 (vendor blogs, unverified).',bands:[{lo:30,hi:45,k:'typ',lab:'Service-heavy 30–45 days'}]},
      note:'Residential customers pay at the door, which is why this runs far below the published range.'},
    gross_margin:{review:'monthly',owner:'GM / controller',
      what:'Revenue less the direct cost of the work: materials, equipment and field labour.',why:'It pays for everything else: office, vans, marketing, the owner. Each point lost goes straight off the bottom line.',moves:'Price book updates against rising equipment costs, technician productivity, and the mix between service (higher margin) and install.',
      ref:{kind:'none',text:'Published targets of 50–55% blended (service 50–65%, install 40–55%) leave field labour out of cost of sales. This figure includes it, so it reads 15–20 points lower and should not be compared with them.'},
      note:'From the ledger, whole months only.'},
    overhead_share:{short:'Overhead % of revenue',review:'monthly',owner:'Owner',
      what:'Office wages, rent, vehicles, insurance, software, marketing and fees, as a share of revenue.',why:'Overhead grows in steps (a new manager, a new van) while revenue grows smoothly. Watch it when hiring.',moves:'Hiring ahead of revenue, fleet size, and marketing spend.',
      ref:{kind:'vendor',text:'30–45% of revenue is typical (ServiceTitan); 25–35% is the target (Simpro).',bands:[{lo:30,hi:45,k:'typ',lab:'Typical 30–45%'},{lo:25,hi:35,k:'top',lab:'Target 25–35%'}]}},
    net_margin:{review:'monthly',owner:'Owner',
      what:'What is left of each revenue dollar after every cost.',why:'It funds trucks, hires and a cash reserve, and sets what the business is worth to a buyer.',moves:'Pricing (flat-rate shops net 7% vs 4%), revenue per technician, and overhead added faster than revenue.',
      ref:{kind:'measured',text:'The average contractor nets about 6% (ACCA/Farmington 2025, 1,000+ contractors). 10% is what sustainable growth needs; vendors call 10–20% healthy.',bands:[{lo:5,hi:12,k:'typ',lab:'Most firms 5–12%; average 6%'},{lo:10,hi:20,k:'top',lab:'Top performers 10–20%'}]},
      note:'From the ledger, whole months only.'},
    net_profit:{review:'monthly',owner:'Owner',
      what:'Revenue less every cost, in dollars, for the whole months in the period.',why:'Net margin says how efficient the business is; net profit says how much money that actually is.',moves:'Revenue, gross margin and overhead together.',
      ref:{kind:'none',text:'Your own last year is the reference.'},
      note:'From the ledger, whole months only.'},
    active_memberships:{review:'monthly',owner:'Operations',
      what:'Maintenance agreements in force at the end of the period.',why:'Recurring revenue that fills the shoulder seasons, and the customers most likely to call you rather than a competitor. Buyers pay 0.5–2.5 turns more for it.',moves:'Agreements sold on visits (below), renewals, and cancellations.',
      ref:{kind:'vendor',text:'No size-free benchmark. A rule of thumb is 40–80 agreements per service technician.'},
      note:'A level, not a flow: it is read at the period end and never added up.'},
    agreement_attach_rate:{review:'weekly',owner:'Service manager',
      what:'Share of service and maintenance visits where the customer signed an agreement.',why:'Every visit is a chance to turn a one-off customer into a recurring one.',moves:'Offering it on every call, technician spiffs, and the price of the plan.',
      ref:{kind:'vendor',text:'ServiceTitan sets ≥30% of service calls as the target. No measured average is published.',bands:[{lo:30,hi:null,k:'top',lab:'Target ≥30% of calls'}]}},
    renewal_rate:{short:'Agreement renewals',review:'monthly',owner:'Operations',
      what:'Agreements that came due in the period and were renewed.',why:'Renewals are cheaper than new sales. Low renewal means members do not feel the value between visits.',moves:'Whether both tune-ups were actually done, reminders before expiry, and auto-renewal.',
      ref:{kind:'vendor',text:'70–75% median, 85%+ for top performers (Oxmaint, ACHR News; secondary sources, unverified).',bands:[{lo:70,hi:75,k:'typ',lab:'Median 70–75%'},{lo:85,hi:null,k:'top',lab:'Top 85%+'}]}},
    tech_lead_rate:{review:'weekly',owner:'Service manager',
      what:'Service and maintenance visits followed within 30 days by a replacement estimate at the same address.',why:'Technicians see aging systems first. Leads they set close at 75–85%, against 25–35% for marketing leads.',moves:'Training technicians to flag systems 10+ years old, a lead spiff, and a fast hand-off to the comfort advisor.',
      ref:{kind:'vendor',text:'ServiceTitan targets a lead on at least 1 in 10 service calls and 1 in 18 maintenance calls; other guides say ≥20%. No measured average.',bands:[{lo:20,hi:null,k:'top',lab:'Target: leads on ≥20% of calls'}]},
      note:'Derived: no field links an estimate to the visit that found it. Linked by address within 30 days.'},
    returning_revenue_share:{short:'Returning-customer revenue',review:'monthly',owner:'Owner',
      what:'Share of job revenue from customers who had been invoiced before.',why:'Work that comes back without marketing is the cheapest revenue the business has.',moves:'Agreements, service quality, and staying in touch between visits.',
      ref:{kind:'none',text:'No published figure.'}},
    technicians_working:{review:'monthly',owner:'GM',
      what:'Technicians who completed at least one job in the period.',why:'The ceiling on everything upstream: booked work with nobody to do it becomes a backlog, then a lost customer.',moves:'Hiring, turnover (about 16% a year in the trade) and seasonal overtime.',
      ref:{kind:'measured',text:'Industry tech turnover is about 16% a year; about 30% of techs are over 55.'}},
    revenue_per_technician:{review:'monthly',owner:'GM',
      what:'Job revenue per working technician, annualised.',why:'The truest productivity number. When headcount grows faster than revenue per head, margin falls even as revenue rises.',moves:'Ticket size, jobs per day, drive time, and how long new hires take to ramp.',
      ref:{kind:'vendor',text:'$130–250k a year typical; $180–280k for strong service technicians (Simpro, Oxmaint). A rule of thumb is billing about 5× total compensation.',bands:[{lo:130000,hi:250000,k:'typ',lab:'Typical $130–250k'},{lo:180000,hi:280000,k:'top',lab:'Service top $180–280k'}]},
      note:'Short periods carry the season with them: a summer quarter annualises high, a spring quarter low.'},
    jobs_per_technician_day:{short:'Jobs per tech per day',review:'weekly',owner:'Dispatch',
      what:'Completed jobs per day a technician worked.',why:'Too few and the truck is idle; too many and callbacks and resignations follow.',moves:'Dispatch routing, drive time, job mix (installs take a day; tune-ups an hour) and emergencies.',
      ref:{kind:'vendor',text:'Demand service technicians typically run 3–5 calls a day; maintenance technicians 6–8 (vendor ranges). One shop pushed from 4 to 6 and six techs quit the same week (ACHR News).',bands:[{lo:3,hi:5,k:'typ',lab:'Demand techs 3–5/day'}]}}}};

/* ---------------- calendar: day index -> the start of its week, month, quarter, year ---------------- */
const GORD=['second','minute','hour','day','week','month','quarter','year'],GRAINS=['day','week','month','quarter','year'];
const GI=g=>GORD.indexOf(g);
const CAL={lo:-430};
const dix=x=>Math.round((x-DAY0)/864e5);
function calInit(){const hi=D.span.days+70;['week','month','quarter','year'].forEach(g=>CAL[g]=[]);
  for(let i=CAL.lo;i<=hi;i++){const d=dayOf(i),y=d.getFullYear(),mo=d.getMonth();
    CAL.week.push(i-((d.getDay()+6)%7));CAL.month.push(i-(d.getDate()-1));
    CAL.quarter.push(dix(new Date(y,Math.floor(mo/3)*3,1)));CAL.year.push(dix(new Date(y,0,1)));}
  CAL.end=D.span.days-1;}
const bk=(g,d)=>g==='day'?d:CAL[g][d-CAL.lo];
const bEnd=(g,k)=>g==='day'?k:bk(g,k+{week:7,month:32,quarter:93,year:367}[g])-1;
function buckets(a,b,g){const out=[];let k=bk(g,a);while(k<=b){out.push(k);k=bEnd(g,k)+1;}return out;}
function bLab(g,k){const d=dayOf(k),yy="'"+String(d.getFullYear()).slice(2);
  return g==='day'?fmtDay(k):g==='week'?'wk of '+fmtDay(k):g==='month'?fmtMon(k):g==='quarter'?'Q'+(Math.floor(d.getMonth()/3)+1)+' '+yy:String(d.getFullYear());}
const fullDay=k=>{const d=dayOf(k);return MONN[d.getMonth()]+' '+d.getDate()+', '+d.getFullYear();};
const monBack=(k,n)=>{for(let i=0;i<n;i++)k=bk('month',k-1);return k;};
const PERIODS=[['m1','Last full month'],['m3','Last 3 full months'],['m12','Last 12 full months'],['ytd','This year so far'],['all','Everything'],['d30','Last 30 days'],['d90','Last 90 days']];
const PMON={m1:1,m3:3,m12:12};
function mRange(key){const E=CAL.end,ms=bk('month',E);
  return key==='d30'?[E-29,E]:key==='d90'?[E-89,E]:key==='ytd'?[bk('year',E),E]:key==='all'?[0,E]:[monBack(ms,PMON[key]||12),ms-1];}
function shiftYear(d){const ms=bk('month',d),x=dayOf(ms);x.setFullYear(x.getFullYear()-1);const m2=dix(x);
  return bk('month',d+1)===d+1?bEnd('month',m2):m2+(d-ms);}
function mCmp(r,mode,key){if(mode==='none'||key==='all')return null;const[a,b]=r;let c;
  if(mode==='year')c=[shiftYear(a),shiftYear(b)];
  else if(PMON[key])c=[monBack(a,PMON[key]),a-1];else c=[a-(b-a+1),a-1];
  return c[0]<0?null:c;}
const rangeText=r=>fullDay(r[0])+' to '+fullDay(r[1]);

/* ---------------- definitions: read, checked against the real columns, then compiled ---------------- */
const MX={list:[],by:{},dims:[],dim:{},memo:new Map(),dash:[]};
function parseExpr(text){
  const m=/^\s*(sum|count_distinct|count)\s*\(\s*([\w.]*(?:\s*,\s*[\w.]+)*)\s*\)\s*(?:where\s+(.+?))?\s*$/i.exec(text||'');
  if(!m)throw new Error('Write it as sum(column), count() or count_distinct(column), then optionally: where condition and condition.');
  const fn=m[1].toLowerCase(),cols=m[2]?m[2].split(/\s*,\s*/):[],col=cols.join(', ');
  if(fn==='sum'&&cols.length>1)throw new Error('sum() takes one column. Several columns only make sense in count_distinct().');
  if(fn==='count'&&col)throw new Error('count() takes no column. To count different values use count_distinct('+col+').');
  if(fn!=='count'&&!col)throw new Error(fn+'() needs a column.');
  const where=(m[3]?m[3].split(/\s+and\s+/i):[]).map(t=>{t=t.trim();let x;
    if(x=/^not\s+([\w.]+)$/i.exec(t))return{c:x[1],op:'false'};
    if(x=/^([\w.]+)\s+is\s+not\s+empty$/i.exec(t))return{c:x[1],op:'filled'};
    if(x=/^([\w.]+)\s+is\s+empty$/i.exec(t))return{c:x[1],op:'empty'};
    if(x=/^([\w.]+)\s*(!=|>=|<=|=|>|<)\s*(?:'([^']*)'|(-?\d+(?:\.\d+)?))$/.exec(t))return{c:x[1],op:x[2],v:x[3]!=null?x[3]:+x[4]};
    if(x=/^([\w.]+)\s+in\s*\(\s*('[^']*'(?:\s*,\s*'[^']*')*)\s*\)$/i.exec(t))return{c:x[1],op:'in',v:x[2].match(/'[^']*'/g).map(s=>s.slice(1,-1))};
    if(x=/^([\w.]+)$/.exec(t))return{c:x[1],op:'true'};
    throw new Error('Could not read the condition "'+t+'". Use: column = \'value\', column != \'value\', column in (\'a\', \'b\'), column > 100, column is empty, column, not column.');});
  return{fn,col,cols,where};}
const lit=v=>typeof v==='number'?String(v):"'"+v+"'";
const canonT=t=>t.op==='true'?t.c:t.op==='false'?'not '+t.c:t.op==='empty'?t.c+' is empty':t.op==='filled'?t.c+' is not empty':
  t.op==='in'?t.c+' in ('+t.v.map(lit).join(', ')+')':t.c+' '+t.op+' '+lit(t.v);
const canon=a=>a.fn+'('+a.col+')'+(a.where.length?' where '+a.where.map(canonT).join(' and '):'');
const srcObj=id=>OX.model[id]||OX.ds[id];
const colsOf=o=>o.kind==='model'?o.cols:o.cols.map(c=>c.n);
const refName=o=>(o.kind==='model'?'model ':'dataset ')+oname(o);

/* What this prototype holds in the browser, standing in for the model tables. Not configuration. */
function protoBind(){const J=D.jobs,T=D.dims,C=D.calls,S=D.spend,M=D.memb,E=D.est,techs=T.tech.map(t=>t.name);
  const seq=n=>Array.from({length:n},(_,i)=>i),mday=m=>dix(new Date(m+'-01T00:00:00'));
  const jd={trade:J.t,line:J.l,unit:J.b,channel:J.c,job_type:J.j,technician:J.k,work_kind:J.e},jn=seq(J.d.length);
  const mend=m=>{const x=new Date(m+'-01T00:00:00');return dix(new Date(x.getFullYear(),x.getMonth()+1,0));},dso=D.cash.map(r=>r.dso||0);
  const pl=D.pl.map(r=>mday(r.m)),ca=D.cash.map(r=>mday(r.m));
  const lvl=v=>({day:D.cash.map(r=>mend(r.m)),dims:{},held:'one value per month end',val:v.map((x,i)=>+(x-(i?v[i-1]:0)).toFixed(1)),show:[['period',D.cash.map(r=>mend(r.m)),'day'],['value',v]]});
  return{
    invoice_line:{day:J.d,dims:jd,held:'summed per job',cols:{date:{day:1},revenue:{num:J.r},cost:{num:J.x},job_id:{num:jn},technician:{dict:J.k,of:techs},
      trade:{dict:J.t,of:T.trade},line:{dict:J.l,of:T.line},channel:{dict:J.c,of:T.channel},job_type:{dict:J.j,of:T.jobtype},sku:{eq:{'MEM-AGR':J.m}},
      work_kind:{dict:J.e,of:T.engine},first_job:{bool:J.f}},
      show:[['date',J.d,'day'],['job_type',J.j,T.jobtype],['work_kind',J.e,T.engine],['trade',J.t,T.trade],['channel',J.c,T.channel],['technician',J.k,techs],['revenue',J.r],['cost',J.x],['first_job',J.f,YN]]},
    job:{day:J.d,dims:jd,held:'completed jobs only',cols:{date:{day:1},job_id:{num:jn},status:{konst:'Completed'},job_type:{dict:J.j,of:T.jobtype},trade:{dict:J.t,of:T.trade},
      line:{dict:J.l,of:T.line},unit:{dict:J.b,of:T.bu},channel:{dict:J.c,of:T.channel},lead_technician:{dict:J.k,of:techs},
      work_kind:{dict:J.e,of:T.engine},caused_callback:{bool:J.q},set_replacement_lead:{bool:J.g}},
      show:[['date',J.d,'day'],['job_type',J.j,T.jobtype],['work_kind',J.e,T.engine],['trade',J.t,T.trade],['unit',J.b,T.bu],['channel',J.c,T.channel],['lead_technician',J.k,techs],
        ['caused_callback',J.q,YN],['set_replacement_lead',J.g,YN]]},
    customer:{day:J.d,pre:J.f,dims:{trade:J.t,unit:J.b,channel:J.c},held:'as the first invoiced job of each household',cols:{first_seen:{day:1},customer_key:{num:jn}},
      show:[['first_seen',J.d,'day'],['job.trade',J.t,T.trade],['job.unit',J.b,T.bu],['job.channel',J.c,T.channel]]},
    'servicetitan.estimates':{day:E.d,days:{createdOn:E.d,decidedOn:E.dec},dims:{},cols:{createdOn:{day:1},decidedOn:{day:1},id:{num:seq(E.d.length)},subtotal:{num:E.a},'status.name':{dict:E.s,of:T.estatus}},
      show:[['createdOn',E.d,'day'],['decidedOn',E.dec,'day'],['status.name',E.s,T.estatus],['subtotal',E.a]]},
    'servicetitan.membership_status_changes':{day:M.d,dims:{},cols:{statusChangeAsOf:{day:1},id:{num:seq(M.d.length)},eventType:{dict:M.e,of:T.mevent},toStatus:{dict:M.s,of:T.mstatus}},
      show:[['statusChangeAsOf',M.d,'day'],['eventType',M.e,T.mevent],['toStatus',M.s,T.mstatus]]},
    call:{day:C.d,dims:{channel:C.c},counted:'per day and channel',forms:{'count()':C.n,"count() where answer_status = 'answered'":C.a,
      "count() where answer_status != 'answered'":C.n.map((n,i)=>n-C.a[i]),'count() where booked_tag':C.b}},
    spend_item:{day:S.d,dims:{channel:S.c},counted:'per day and channel',forms:{'sum(spend)':S.v}},
    lead:{day:S.d,dims:{channel:S.c},counted:'per day and channel',forms:{"count() where kind = 'Purchased lead'":S.l,"count() where kind = 'Purchased lead' and not contacted":S.u}},
    membership:{day:M.d,dims:{},counted:'as +1 for each change to Active and -1 for each change to Expired',forms:{"count() where status = 'Active'":M.s.map(s=>s===0?1:s===1?-1:0)}},
    ledger_entry:{day:pl,dims:{},counted:'per month and section',forms:{"sum(amount) where section = 'Income'":D.pl.map(r=>r.rev),
      "sum(amount) where section = 'Cost of goods sold'":D.pl.map(r=>r.cogs),"sum(amount) where section = 'Expense'":D.pl.map(r=>r.opex)}},
    'servicetitan.invoices':{day:ca,dims:{},counted:'per month',forms:{'sum(total)':D.cash.map(r=>r.billed)}},
    'servicetitan.payments':{day:ca,dims:{},counted:'per month',forms:{'sum(total)':D.cash.map(r=>r.collected)}},
    // what a SQL measure returns, held as the change from one month end to the next so that a level reads like any other level
    sql:{days_sales_outstanding:{day:D.cash.map(r=>mend(r.m)),dims:{},held:'one value per month end',val:dso.map((v,i)=>+(v-(i?dso[i-1]:0)).toFixed(1)),
      show:[['period',D.cash.map(r=>mend(r.m)),'day'],['value',dso]]},
      open_receivables:lvl(D.cash.map(r=>r.ar||0)),open_payables:lvl(D.cash.map(r=>r.ap||0)),days_payable_outstanding:lvl(D.cash.map(r=>r.dpo||0))}};}
const YN=['no','yes'];
function term(B,t,notes){const s=B.cols[t.c],bad=m=>{throw new Error(m);};
  if(!s)bad('This prototype does not hold the column '+t.c+', so it cannot preview a condition on it.');
  if(s.day)bad('The period is chosen when the measure is read, so '+t.c+' cannot be a condition.');
  if(s.konst!=null){const ok=t.op==='='?t.v===s.konst:t.op==='!='?t.v!==s.konst:t.op==='in'?t.v.includes(s.konst):t.op==='filled';return()=>ok;}
  if(s.eq){const a=s.eq[t.v];if(!a||(t.op!=='='&&t.op!=='!='))bad('This prototype holds '+t.c+' only as: '+Object.keys(s.eq).map(lit).join(', ')+'.');
    return t.op==='='?i=>a[i]===1:i=>a[i]!==1;}
  if(s.bool){const a=s.bool;if(t.op==='true')return i=>a[i]===1;if(t.op==='false')return i=>a[i]!==1;
    bad(t.c+' holds yes or no. Write it as '+t.c+' or not '+t.c+'.');}
  if(t.op==='true'||t.op==='false')bad(t.c+' does not hold yes or no. Compare it with a value.');
  if(s.dict){const a=s.dict,ix=v=>{const k=s.of.indexOf(v);if(k<0)notes.push('No row has '+t.c+' = '+lit(v)+'.');return k;};
    if(t.op==='='){const k=ix(t.v);return i=>a[i]===k;}
    if(t.op==='!='){const k=ix(t.v);return i=>a[i]!==k;}
    if(t.op==='in'){const ks=new Set(t.v.map(ix));return i=>ks.has(a[i]);}
    if(t.op==='empty')return i=>a[i]<0;
    if(t.op==='filled')return i=>a[i]>=0;
    bad(t.c+' holds text. Compare it with =, !=, in (...), is empty or is not empty.');}
  const a=s.num;
  if(t.op==='empty')return i=>a[i]==null||a[i]<0;
  if(t.op==='filled')return i=>a[i]!=null&&a[i]>=0;
  if(typeof t.v!=='number')bad(t.c+' holds numbers. Compare it with a number, for example '+t.c+' > 100.');
  const v=t.v;return{'=':i=>a[i]===v,'!=':i=>a[i]!==v,'>':i=>a[i]>v,'<':i=>a[i]<v,'>=':i=>a[i]>=v,'<=':i=>a[i]<=v}[t.op];}
function compile(m,ast){const o=srcObj(m.source);
  if(m.sql!=null){const B=MX.bind.sql[m.id];
    if(!B)throw new Error('SQL is run by the database when the measure is built. This prototype has no database, so there is nothing to preview.');
    return{day:B.day,n:B.day.length,dim:{},pre:null,stock:m.sem==='stock',notes:[],B,kind:'num',val:B.val};}
  const B=MX.bind[m.source];
  if(!B)throw new Error('This prototype does not hold '+refName(o)+' in the browser, so there is nothing to preview.');
  const day=B.days?B.days[m.time]:B.day;
  if(!day)throw new Error('This prototype does not hold '+refName(o)+' by '+m.time+', so there is nothing to preview.');
  const c={day,n:day.length,dim:B.dims,pre:B.pre||null,stock:m.sem==='stock',notes:[],B};
  m.dims.forEach(d=>{if(!B.dims[d])throw new Error('This prototype does not hold '+d+' for '+refName(o)+'.');});
  if(B.forms){const w=B.forms[canon(ast)];
    if(!w)throw new Error('This prototype holds '+refName(o)+' already counted '+B.counted+', so it can only preview: '+Object.keys(B.forms).join('; ')+'.');
    c.kind='num';c.val=w;return c;}
  const ps=ast.where.map(t=>term(B,t,c.notes));
  c.pred=ps.length?i=>{for(const p of ps)if(!p(i))return false;return true;}:null;
  if(ast.fn==='count'){c.kind='one';return c;}
  if(ast.cols.length>1){   // different combinations: one number per row that is the same exactly when every column is
    const as=ast.cols.map(n=>{const x=B.cols[n];if(!x)throw new Error('This prototype does not hold the column '+n+', so there is nothing to preview.');
      const a=x.day?day:x.num||x.dict;if(!a)throw new Error('This prototype cannot count different values of '+n+'.');return a;});
    c.kind='set';c.val=as[0].map((_,i)=>{let v=0;for(const a of as){if(a[i]==null||a[i]<0)return -1;v=v*8192+a[i];}return v;});return c;}
  const s=B.cols[ast.col];
  if(!s)throw new Error('This prototype does not hold the column '+ast.col+', so there is nothing to preview.');
  if(ast.fn==='sum'){if(!s.num)throw new Error('sum() needs a column of numbers. '+ast.col+' holds '+(s.day?'dates':'text')+'.');c.kind='num';c.val=s.num;}
  else{c.kind='set';c.val=s.num||s.dict;if(!c.val)throw new Error('This prototype cannot count different values of '+ast.col+'.');}
  return c;}
const BUILTIN={days:'the number of days in the period being read'};
const fIds=x=>x.formula!=null?(x.formula.match(/[A-Za-z_]\w*/g)||[]).filter(i=>!BUILTIN[i]):[];
function reaches(x,id,reg,seen){if(seen.includes(x.id))return false;seen.push(x.id);
  return fIds(x).some(i=>i===id||(reg[i]&&reaches(reg[i],id,reg,seen)));}
/* resolve one definition: errors are typed results, the wording is assembled from them */
function resolve(m,reg,stack){
  if(m.done)return m;m.done=1;m.errs=[];m.proto=null;m.c=null;m.fn=null;
  const E=(kind,text)=>m.errs.push({kind,text});
  if(m.formula!=null){m.base=false;m.inputs=[];
    if(!/^[\w\s+\-*/().]+$/.test(m.formula))E('syntax','A formula may only use measure names, numbers, + - * / and brackets.');
    else{m.inputs=[...new Set(fIds(m))];
      if(!m.inputs.length)E('syntax','A formula needs at least one measure.');
      m.inputs.forEach(i=>{const x=reg[i];
        if(!x)E('unknown_measure','There is no measure called '+i+'.');
        else if(i===m.id||reaches(x,m.id,reg,[]))E('cycle',x.name+' is calculated from this measure, so it cannot also be an input to it.');
        else{resolve(x,reg,[...stack,m.id]);if(!x.ok)E('input','Its input '+x.name+' cannot be calculated.');}});
      if(!m.errs.length)try{m.fn=new Function(...m.inputs,'days','"use strict";return ('+m.formula+');');m.fn(...m.inputs.map(()=>1),1);}
        catch(e){m.fn=null;E('syntax','The formula cannot be read: '+e.message+'.');}}
    const ins=m.inputs.map(i=>reg[i]).filter(x=>x&&x.bases);
    m.bases=[...new Set(ins.flatMap(x=>x.bases))];m.objs=[...new Set(ins.flatMap(x=>x.objs))];
    m.grain=ins.reduce((g,x)=>GI(x.grain)>GI(g)?x.grain:g,'day');
    m.dims=ins.length?ins[0].dims.filter(d=>ins.every(x=>x.dims.includes(d))):[];
    const sems=new Set(ins.map(x=>x.sem));m.sem=sems.size===1?[...sems][0]:'mixed';
    m.ok=!m.errs.length;m.live=m.ok&&ins.every(x=>x.live);
    if(m.ok&&!m.live)m.proto=(ins.find(x=>!x.live)||{}).proto;
    return m;}
  m.base=true;m.inputs=[];m.bases=[m.id];m.objs=m.sql!=null?[...new Set([m.source,...(m.reads||[])])]:[m.source];m.dims=m.dims||[];
  const o=srcObj(m.source);let ast=null;
  m.objs.forEach(id=>{if(!srcObj(id))E('no_object','Nothing called '+id+' is set up here. The measure needs a dataset or a model with that name.');});
  if(m.sql==null)try{ast=parseExpr(m.expr);}catch(e){E('syntax',e.message);}
  else if(m.dims.length)E('no_dimension_map','A SQL measure can be split only by what its query returns. This one returns period and value.');
  if(o){const cols=colsOf(o);
    if(ast)[...new Set([...ast.cols,...ast.where.map(t=>t.c)].filter(Boolean))].forEach(c=>{if(!cols.includes(c))E('no_column','The column '+c+' is not in '+refName(o)+'.');});
    if(!cols.includes(m.time))E('no_column','The time field '+(m.time||'(none)')+' is not in '+refName(o)+'.');
    m.dims.forEach(d=>{const x=MX.dim[d];
      if(!x)E('no_dimension','There is no dimension called '+d+'.');
      else if(!x.on[m.source])E('no_dimension_map','The dimension '+x.name+' is not mapped onto '+refName(o)+'.');});
    if(o.kind==='dataset'&&o.grain&&GI(m.grain)<GI(o.grain))E('grain',refName(o)+' arrives by the '+o.grain+', so the measure cannot go finer than that.');}
  if(!GRAINS.includes(m.grain))E('grain','The finest grain has to be one of: '+GRAINS.join(', ')+'.');
  m.ok=!m.errs.length;
  if(m.ok)try{m.c=compile(m,ast);}catch(e){m.proto=e.message;}
  m.live=m.ok&&!!m.c;return m;}

/* ---------------- the engine: one pass over the rows per base measure, formulas on top ---------------- */
function baseMap(m,q){const c=m.c,day=c.day,n=c.n,lo=c.stock?-1e9:q.a,b=q.b,out=new Map(),fl=[];
  for(const d in q.filt||{}){if(m.dims.includes(d))fl.push([c.dim[d],q.filt[d]]);else if(!q.loose)throw new Error(m.name+' has no '+d+' to filter by.');}
  const kc=q.by?c.dim[q.by]:null,g=q.g,set=c.kind==='set',one=c.kind==='one',val=c.val,pre=c.pre,pred=c.pred;
  rows:for(let i=0;i<n;i++){const d=day[i];if(d<lo||d>b)continue;if(pre&&!pre[i])continue;
    for(let f=0;f<fl.length;f++)if(fl[f][0][i]!==fl[f][1])continue rows;
    if(pred&&!pred(i))continue;
    const k=kc?kc[i]:g?bk(g,d):0;
    if(set){const v=val[i];if(v==null||v<0)continue;let s=out.get(k);if(!s)out.set(k,s=new Set());s.add(v);}
    else out.set(k,(out.get(k)||0)+(one?1:val[i]));}
  if(set)for(const[k,s]of out)out.set(k,s.size);
  if(c.stock&&g&&!kc){   // a level: every change up to the end of each bucket, not only the changes inside it
    const keys=[...out.keys()].sort((x,y)=>x-y),res=new Map();let run=0,j=0;
    for(const k of buckets(q.a,b,g)){while(j<keys.length&&keys[j]<=k){run+=out.get(keys[j]);j++;}res.set(k,run);}
    return res;}
  return out;}
function mMap(m,q){const reg=m.reg||MX.by,key=m.id+'|'+q.a+'|'+q.b+'|'+(q.g||'')+'|'+(q.by||'')+'|'+(q.loose?'~':'')+JSON.stringify(q.filt||{});
  if(!m.draft&&MX.memo.has(key))return MX.memo.get(key);
  let out;
  if(m.base)out=baseMap(m,q);
  else{const ins=m.inputs.map(i=>mMap(reg[i],q)),keys=new Set();ins.forEach(x=>x.forEach((_,k)=>keys.add(k)));out=new Map();
    keys.forEach(k=>{const vs=ins.map(x=>x.get(k));
      if(vs.some(v=>v===null)){out.set(k,null);return;}
      const days=q.g&&!q.by?Math.min(bEnd(q.g,k),q.b)-Math.max(k,q.a)+1:q.b-q.a+1;
      const v=m.fn(...vs.map(v=>v||0),days);out.set(k,Number.isFinite(v)?v:null);});}
  if(!m.draft)MX.memo.set(key,out);return out;}
const Q=(r,filt,loose)=>({a:r[0],b:r[1],filt:filt||{},loose:!!loose});
function mVal(m,r,filt,loose){const v=mMap(m,Q(r,filt,loose)).get(0);return v===undefined?(m.base?0:null):v;}
function mSeries(m,r,g,filt,loose){const x=mMap(m,Object.assign(Q(r,filt,loose),{g}));return buckets(r[0],r[1],g).map(k=>{const v=x.get(k);return{k,v:v===undefined?(m.base?0:null):v};});}
function mBy(m,r,dim,filt,loose){return mMap(m,Object.assign(Q(r,filt,loose),{by:dim}));}
function rowCount(m,r,filt){const c=m.c;let n=0;const fl=[];for(const d in filt||{})fl.push([c.dim[d],filt[d]]);
  rows:for(let i=0;i<c.n;i++){const d=c.day[i];if(d<(c.stock?-1e9:r[0])||d>r[1])continue;if(c.pre&&!c.pre[i])continue;
    for(const[a,v]of fl)if(a[i]!==v)continue rows;if(c.pred&&!c.pred(i))continue;n++;}return n;}

/* ---------------- formats ---------------- */
const UNIT={money:'Money',count:'Count',pct:'Percentage',num:'Number',days:'Days'};
function mf(m,v){if(v==null)return'—';
  return m.unit==='money'?(Math.abs(v)>=1e5?fk(v):Math.abs(v)<100?'$'+v.toFixed(2):fd(v)):m.unit==='pct'?(v*100).toFixed(m.decimals||1)+'%':m.unit==='num'?v.toFixed(2):m.unit==='days'?v.toFixed(1)+' days':fm(v);}
function mDelta(m,now,was){if(now==null||was==null)return null;
  let t,d=now-was;if(m.unit==='pct')t=(d>=0?'+':'')+(d*100).toFixed(m.decimals||1)+' pts';else if(m.unit==='days')t=(d>=0?'+':'')+d.toFixed(1)+' days';else if(!was)return null;else t=pc(d/Math.abs(was)*100);
  const good=!m.better||Math.abs(d)<1e-12?'flat':(d>0)===(m.better==='higher')?'up':'dn';
  return{t,cls:good};}
const deltaEl=x=>x?$('span',{class:'dl '+x.cls,text:x.t}):$('span',{class:'flat',text:'—'});
const SEM={flow:'Flow: adds up over time',stock:'Level: read at the end of the period',mixed:'A flow divided by a level'};
const aggText=m=>!m.base?'Recalculated from its inputs for every period and slice. Never averaged.':m.sql!=null?'Whatever the query returns for each period. Never added up or averaged afterwards.':m.sem==='stock'?'Over time: the last value. Across slices: a sum.':
  /^count_distinct/.test(m.expr)?'Different values are merged, then counted. Never added up.':'A sum, over time and across slices.';
const aggShort=m=>!m.base?'recalculated':m.sql!=null?'as the query returns it':m.sem==='stock'?'last value':/^count_distinct/.test(m.expr)?'merged count':'sum';
const topicOf=m=>MCFG.topics.find(t=>t[0]===m.topic)||['','Other',''];

/* ---------------- preparation: runs inside prepOps, once the models and datasets are indexed ---------------- */
function prepMeasures(){calInit();MX.bind=protoBind();
  const cfg=x=>({pack:x.local?null:PACK,changes:x.changes||[]});
  MX.dims=MCFG.dimensions.map(d=>Object.assign({},d,{kind:'dimension',route:'dimension-'+slug(d.id),cfg:cfg(d),issues:[],
    labels:d.values==='tech'?D.dims.tech.map(t=>t.name):D.dims[d.values]}));
  MX.dim={};MX.dims.forEach(d=>MX.dim[d.id]=d);
  MX.dims.forEach(d=>{d.errs=[];Object.entries(d.on).forEach(([oid,col])=>{const o=srcObj(oid);
    if(!o){d.errs.push('Nothing called '+oid+' is set up here.');return;}
    const p=col.split('.'),t=p.length>1?OX.model[p[0]]:o,c=p[p.length-1];
    if(!t||!colsOf(t).includes(c))d.errs.push('The column '+col+' was not found for '+refName(o)+'.');});
    if(d.errs.length)d.issues.push({c:'c',t:'Mapping broken'});});
  MX.list=MCFG.measures.map(c=>Object.assign({},c,{kind:'measure',route:'measure-'+slug(c.id),star:!!c.star,cfg:cfg(c),issues:[]}));
  MX.by={};MX.list.forEach(m=>MX.by[m.id]=m);
  MX.list.forEach(m=>resolve(m,MX.by,[]));
  MX.list.forEach(m=>{m.about=MCFG.about[m.id]||null;m.short=m.about&&m.about.short||m.name;});
  MX.list.forEach(m=>{m.usedBy=MX.list.filter(x=>x.inputs.includes(m.id));});
  prepDashboards();      // what each dashboard declares, checked against the measures and dimensions above
  MX.dims.forEach(d=>d.measures=MX.list.filter(m=>m.dims.includes(d.id)));
  O.models.forEach(m=>m.metrics=MX.list.filter(x=>x.base&&x.source===m.id));
  O.datasets.forEach(d=>d.metrics=MX.list.filter(x=>x.base&&x.objs.includes(d.id)));}
/* everything a measure stands on, nearest first: the objects it reads, then what those read */
function mUp(m){const seen=new Map(),q=m.objs.filter(srcObj).map(id=>[id,1]);
  while(q.length){const[id,direct]=q.shift();if(seen.has(id))continue;const o=srcObj(id);if(!o)continue;seen.set(id,{o,direct});
    if(o.kind==='model')o.inputs.forEach(i=>q.push([i,0]));}
  return[...seen.values()];}
const mDown=m=>{const out=[],q=[m];while(q.length)q.shift().usedBy.forEach(x=>{if(!out.includes(x)){out.push(x);q.push(x);}});return out;};
/* state: needs the issues of the datasets and models, so it runs at the end of prepOps */
function prepMeasureState(){
  MX.list.forEach(m=>{m.issues=[];m.up=mUp(m);m.down=mDown(m);m.dashAll=[...new Set([...m.dash,...m.down.flatMap(x=>x.dash)])];
    if(!m.ok)m.issues.push({c:m.dash.length?'c':'n',t:m.errs.every(e=>e.kind==='input')?'An input cannot be calculated':'Cannot be calculated'});
    const hard=m.up.filter(u=>u.o.issues[0]&&u.o.issues[0].c==='c').length,soft=m.up.filter(u=>u.o.issues[0]&&u.o.issues[0].c==='w').length;
    if(hard)m.issues.push({c:'w',t:plural(hard,'input')+' overdue or stopped'});
    if(soft)m.issues.push({c:'n',t:plural(soft,'input')+' with open issues'});
    const thru=m.up.map(u=>u.o).filter(o=>o.kind==='dataset'&&o.bind==='event'&&o.hi).map(o=>o.hi).sort();
    m.thru=thru[0]||null;
    m.rank=(m.issues[0]?{c:0,w:1,n:2}[m.issues[0].c]:3)*2+(m.star?0:1);
    // the catalog figures: thirteen whole months ending with the last full one, so the first and the last are a year apart
    m.cat=null;
    if(m.live){const ms=bk('month',CAL.end),r=[monBack(ms,13),ms-1],s=mSeries(m,r,GI(m.grain)>GI('month')?m.grain:'month');
      const cur=mVal(m,[monBack(ms,1),ms-1]),was=mVal(m,[monBack(ms,13),monBack(ms,12)-1]);
      m.cat={ser:s.map(x=>x.v),cur,was};}});
  prepDashState();
  OX.all=[...DX.list,...MX.list,...MX.dims,...OX.all];
  [...DX.list,...MX.list,...MX.dims].forEach(o=>OX.route[o.route]=o);}

/* ---------------- small builders ---------------- */
const MS={per:'m12',grain:'',cmp:'year',by:'',filt:{}};      // one reading state for every measure page, so a period carries from a measure to its inputs
const ymd=k=>{const d=dayOf(k);return d.getFullYear()+'-'+p2(d.getMonth()+1)+'-'+p2(d.getDate());};
const monLong=k=>{const d=dayOf(k);return['January','February','March','April','May','June','July','August','September','October','November','December'][d.getMonth()]+' '+d.getFullYear();};
const code=t=>$('code',{class:'ex',text:t});
const mTag=(m,v)=>$('button',{class:'tag me',type:'button',title:'Open the measure',onclick:()=>openObj(m)},[m.name,v!=null?$('b',{text:' '+v}):null]);
const dashTag=d=>$('button',{class:'tag d',type:'button',title:'Open the dashboard',text:d.name,onclick:()=>openObj(d,{tab:'view'})});
const dimTag=d=>$('button',{class:'tag dm',type:'button',title:'Open the dimension',text:d.name,onclick:()=>openObj(d)});
const srcTag=m=>{const o=srcObj(m.source);return o?objTag(o):$('span',{class:'tag s',text:m.source+' (not set up here)'});};
const sparkOf=(v,c)=>{const x=v.filter(y=>y!=null);return x.length>1?spark(x,c||'var(--s1)'):'';};
const dimLabel=(d,k)=>k==null||k<0||MX.dim[d].labels[k]==null?'(not set)':MX.dim[d].labels[k];
function mState(m){let per=MS.per;const coarse=GI(m.grain)>GI('day');
  if(coarse&&per[0]==='d')per='m12';
  const r=mRange(per);let g=MS.grain||(per==='m1'||per==='d30'?'day':per==='m3'||per==='d90'?'week':'month');
  if(GI(g)<GI(m.grain))g=m.grain;
  const filt={};for(const d in MS.filt)if(m.dims.includes(d))filt[d]=MS.filt[d];
  return{per,r,g,cmp:MS.cmp,cr:mCmp(r,MS.cmp,per),by:m.dims.includes(MS.by)?MS.by:'',filt};}
function pick(label,items,val,on){const s=$('select',{class:'sel','aria-label':label});
  items.forEach(([v,l,off])=>{const o=$('option',{value:v,text:l+(off?' ('+off+')':'')});if(off)o.disabled=true;s.append(o);});
  s.value=val;s.addEventListener('change',()=>on(s.value));
  return $('label',{class:'pk'},[$('span',{class:'lbl',text:label}),s]);}
const CMPLAB={year:'same period last year',prior:'the period before'};
/* the calculation as written, with every input a link carrying its own value for the period */
function calcLine(m,r,filt){const w=$('div',{class:'calc'});
  if(m.sql!=null){w.append(code('SQL'),$('span',{text:'on'}),...m.objs.map(i=>srcObj(i)?objTag(srcObj(i)):$('span',{class:'tag s',text:i+' (not set up here)'})),$('span',{text:'by'}),code(m.time));return w;}
  if(m.base){w.append(code(m.expr),$('span',{text:'on'}),srcTag(m),$('span',{text:'by'}),code(m.time));return w;}
  m.formula.split(/([A-Za-z_]\w*)/).forEach(t=>{if(!t)return;const x=MX.by[t];
    if(BUILTIN[t])w.append($('span',{class:'tag s',title:BUILTIN[t],text:t+(m.live?' '+(r[1]-r[0]+1):'')}));
    else if(x)w.append(mTag(x,m.live&&x.live?mf(x,mVal(x,r,filt)):null));
    else if(/^[A-Za-z_]/.test(t))w.append($('span',{class:'tag s',text:t+' (no such measure)'}));
    else w.append($('span',{class:'opr',text:t.replace(/\//g,'÷').replace(/\*/g,'×').replace(/-/g,'−').trim()}));});
  return w;}
function errBlock(m){const w=$('div',{class:'callout c'});
  w.append($('b',{text:m.errs.every(e=>e.kind==='input')?'An input cannot be calculated':'Cannot be calculated here'}),
    $('ul',{class:'does',style:'margin:5px 0 0'},m.errs.map(e=>$('li',{text:e.text}))));
  if(m.cfg.pack)w.append($('div',{style:'margin-top:6px',text:'Pack '+m.cfg.pack+' ships the name, unit, grain and dimensions of this measure. What it is calculated on has to exist here.'}));
  return w;}

/* ---------------- catalog: measures ---------------- */
V.measures={t:'Measures',data:1,head:listHead('Measures',()=>plural(MX.list.length,'calculation')+' on the models, used by dashboards and by each other',[act('Add a measure',()=>measureEditor(null),'pri')]),build(){
  const ms=bk('month',CAL.end),lab=fmtMon(monBack(ms,1)),objs=[...new Set(MX.list.filter(m=>m.base).map(m=>m.source))].filter(srcObj);
  return card('','',listTable({id:'measures',items:[...MX.list].sort((a,b)=>a.rank-b.rank),ph:'Search measures',onRow:openObj,sorted:'open issues first, then key objects',
    filters:[{id:'topic',opts:[['','Every question'],...MCFG.topics.map(t=>[t[0],t[2]])],test:(m,v)=>m.topic===v},
      {id:'state',opts:[['','Any state'],['open','With open issues'],['broken','Cannot be calculated'],['key','Key objects only'],['ok','No open issues'],['unused','Not on a dashboard']],
        test:(m,v)=>v==='open'?m.issues.length>0:v==='broken'?!m.ok:v==='key'?m.star:v==='ok'?!m.issues.length:!m.dashAll.length},
      {id:'kind',opts:[['','Base and calculated'],['base','Base: reads rows'],['derived','Calculated from other measures'],['stock','Levels'],['local','Local: not from the pack']],
        test:(m,v)=>v==='base'?m.base:v==='derived'?!m.base:v==='stock'?m.sem==='stock':!m.cfg.pack},
      {id:'reads',opts:[['','Stands on anything'],...objs.map(i=>[i,'Stands on '+oname(srcObj(i))])],test:(m,v)=>m.up.some(u=>u.o.id===v)}],
    cols:[{n:'Measure',get:m=>m.name,cell:m=>nameCell(m)},{n:'State',get:m=>m.rank,cell:stChip},
      {n:lab,get:m=>m.cat?m.cat.cur:null,cell:m=>m.cat?mf(m,m.cat.cur):'—',num:1},
      {n:'vs '+fmtMon(monBack(ms,13)),get:m=>m.cat&&m.cat.was?(m.cat.cur-m.cat.was)/Math.abs(m.cat.was):null,cell:m=>m.cat?deltaEl(mDelta(m,m.cat.cur,m.cat.was)):'—',num:1},
      {n:'13 months',get:m=>null,cell:m=>m.cat?$('span',{html:sparkOf(m.cat.ser)}):'—'},
      {n:'Reads',get:m=>m.base?(srcObj(m.source)?oname(srcObj(m.source)):m.source):plural(m.inputs.length,'measure'),cell:m=>m.base?$('span',{class:srcObj(m.source)&&srcObj(m.source).kind==='model'?'':'mono',text:srcObj(m.source)?oname(srcObj(m.source)):m.source}):plural(m.inputs.length,'measure')},
      {n:'Finest',get:m=>GI(m.grain),cell:m=>m.grain},{n:'Splits',get:m=>m.dims.length,cell:m=>m.dims.length?String(m.dims.length):'·',num:1},
      {n:'Dashboards',get:m=>m.dashAll.length,cell:m=>m.dashAll.length?String(m.dashAll.length):'·',num:1},
      {n:'Topic',get:m=>topicOf(m)[1]}]}));}};

/* ---------------- one measure ---------------- */
PAGE.measure={data:1,nav:()=>'measures',
  head:m=>pageHead({crumb:['Measures','measures'],kind:'Measure',title:m.name,o:m,sub:topicOf(m)[2],
    acts:[act('Edit definition',()=>measureEditor(m)),act('Retire',()=>retireMeasure(m)),starAct(m)]}),
  build(m){const out=$('div',{class:'grid'}),tab=OS.tab[m.route]||(m.live?'explore':'config');
    const head=$('div',{class:'c'}),ms=bk('month',CAL.end),r1=[monBack(ms,1),ms-1];
    if(m.live){const x=m.cat;
      head.append($('div',{class:'mhead'},[
        $('div',{class:'mnum'},[$('div',{class:'lbl',text:monLong(r1[0])}),$('div',{class:'mbig',text:mf(m,x.cur)}),
          $('div',{class:'msub'},[deltaEl(mDelta(m,x.cur,x.was)),$('span',{text:'against '+monLong(monBack(ms,13))+': '+mf(m,x.was)})]),
          $('div',{class:'mspk',title:'Thirteen whole months',html:sparkOf(x.ser)})]),
        $('div',{class:'mdef'},[$('p',{class:'lead',style:'margin-bottom:8px',text:m.desc}),calcLine(m,r1),
          facts([['Behaves as',SEM[m.sem]],['Finest grain',cap(m.grain)],['Combines as',cap(aggShort(m))],['Split by',m.dims.length?plural(m.dims.length,'dimension'):'Nothing'],
            ['Data through',m.thru?fullDay(dix(pt(m.thru))):'—']])])]));}
    else head.append($('p',{class:'lead',text:m.desc}),calcLine(m,r1),$('div',{style:'margin-top:10px'},[m.ok?$('div',{class:'callout',text:m.proto}):errBlock(m)]));
    const flow=$('div',{class:'flow',style:'margin:12px 0 0'});
    const cin=$('div',{class:'fcol'},[$('div',{class:'lbl',text:m.base?'Reads':'Calculated from'})]);
    if(m.sql!=null)m.objs.forEach(i=>cin.append(srcObj(i)?objTag(srcObj(i)):$('span',{class:'tag s',text:i})));
    else if(m.base)cin.append(srcTag(m));else{m.inputs.slice(0,5).forEach(i=>cin.append(MX.by[i]?mTag(MX.by[i]):$('span',{class:'tag s',text:i})));
      if(m.inputs.length>5)cin.append(link('and '+(m.inputs.length-5)+' more, under Lineage',()=>setTab(m,'lineage')));}
    const cm=$('div',{class:'fcol mid'},[$('div',{class:'lbl',text:'Measure'}),$('div',{class:'fbox'},[$('b',{text:m.name}),$('span',{text:m.id}),$('span',{text:m.sql!=null?'SQL':m.base?'base':'calculated'})])]);
    const co=$('div',{class:'fcol'},[$('div',{class:'lbl',text:'Used by'})]);
    const users=[...m.usedBy.map(x=>mTag(x)),...m.dash.map(dashTag)];
    users.slice(0,5).forEach(x=>co.append(x));
    if(users.length>5)co.append(link('and '+(users.length-5)+' more, under Lineage',()=>setTab(m,'lineage')));
    if(!users.length)co.append($('span',{class:'base',text:'Nothing yet'}));
    flow.append(cin,$('div',{class:'arr','aria-hidden':'true',text:'→'}),cm,$('div',{class:'arr','aria-hidden':'true',text:'→'}),co);
    head.append(flow);out.append(head);
    out.append(tabs([['explore','Explore'],['rows','Rows'],['lineage','Lineage',m.up.length],['config','Definition']],tab,k=>setTab(m,k)));
    if((tab==='explore'||tab==='rows')&&!m.live)out.append(card(tab==='explore'?'Explore':'Rows','',note(m.ok?m.proto:'There is nothing to show until the measure can be calculated. The Definition tab lists what is missing.')));
    else if(tab==='explore'){exploreTab(m,out);const a=aboutMeasure(m);if(a)out.append(a);}
    else if(tab==='rows')rowsTab(m,out);
    else if(tab==='lineage')lineageTab(m,out);
    else defTab(m,out);
    return out;}};

/* what the pack says about a measure: shipped text, shown as shipped */
function aboutBody(m,withName){const k=m.about,t=$('div',{class:'teach'}),p=(h,x)=>t.append($('p',{},[$('b',{text:h+' '}),x]));
  if(withName)t.append($('h4',{},[link(m.name,()=>openObj(m))]));
  p('What it is.',k.what);p('Why it matters.',k.why);p('What moves it.',k.moves);
  t.append($('p',{},[$('b',{text:'What good looks like. '}),$('span',{class:'kind '+(k.ref.kind==='mixed'?'vendor':k.ref.kind),text:KINDLAB[k.ref.kind]}),k.ref.text]));
  if(k.note)p('How it is computed here.',k.note);
  return t;}
function aboutMeasure(m){const k=m.about;if(!k)return null;
  const t=aboutBody(m);t.style.maxWidth='78ch';
  t.append($('div',{class:'chips',style:'margin-top:8px'},[$('span',{class:'lbl',text:'Reviewed '+k.review+' · watched by '+k.owner+(m.dash.length?' · shown on':'')}),...m.dash.slice(0,8).map(dashTag),
    m.dash.length>8?link('and '+(m.dash.length-8)+' more, under Lineage',()=>setTab(m,'lineage')):null]));
  return card('About this measure','The text the pack ships with this measure. Colours on the dashboards follow this business’s own history, not the published figures.',t);}
function readingTools(m,st,withSplit){const re=()=>show(m.route),coarse=GI(m.grain)>GI('day'),t=$('div',{class:'tools'});
  t.append(pick('Period',PERIODS.map(([k,l])=>[k,l,coarse&&k[0]==='d'?'finer than this measure goes':null]),st.per,v=>{MS.per=v;MS.grain='';re();}));
  if(withSplit){t.append(pick('Every',GRAINS.map(g=>[g,cap(g),GI(g)<GI(m.grain)?'finer than this measure goes':null]),st.g,v=>{MS.grain=v;re();}),
    pick('Against',[['year','Same period last year'],['prior','The period before'],['none','Nothing']],st.cmp,v=>{MS.cmp=v;re();}));
    if(m.dims.length)t.append(pick('Split by',[['','Nothing'],...m.dims.map(d=>[d,MX.dim[d].name])],st.by,v=>{MS.by=v;re();}));}
  Object.keys(st.filt).forEach(d=>t.append($('button',{class:'fchip',type:'button',onclick:()=>{delete MS.filt[d];re();}},
    [$('span',{text:MX.dim[d].name+' '}),$('b',{text:dimLabel(d,st.filt[d])}),$('span',{text:' ×'})])));
  return t;}
function exploreTab(m,out){const st=mState(m),fmt=v=>mf(m,v);
  out.append(readingTools(m,st,true));
  const cur=mSeries(m,st.r,st.g,st.filt),cmp=st.cr?mSeries(m,st.cr,st.g,st.filt):null,labs=cur.map(x=>bLab(st.g,x.k));
  const total=mVal(m,st.r,st.filt),was=st.cr?mVal(m,st.cr,st.filt):null,n=cur.length,last=cur[n-1];
  const ser=[{n:m.name,c:'var(--s1)',v:cur.map(x=>x.v)}];
  if(cmp)ser.push({n:cap(CMPLAB[st.cmp]),c:'var(--dim)',dash:'4 4',v:cur.map((_,i)=>cmp[i]?cmp[i].v:null)});
  const body=[lineC(ser,labs,{fmt,ytick:m.unit==='money'?fk:fmt,zero:m.unit!=='pct',l:52,r:26,aria:m.name+' by '+st.g})];
  body.push(facts([['Whole period',fmt(total)],cmp?[cap(CMPLAB[st.cmp]),fmt(was)]:null,cmp?['Change',deltaEl(mDelta(m,total,was))]:null,
    ['Period',rangeText(st.r)]]));
  if(st.cmp!=='none'&&!st.cr)body.push($('p',{class:'base',style:'margin:8px 0 0',text:st.per==='all'?'There is nothing before everything to compare with.':'The comparison period starts before the data does.'}));
  if(last&&bEnd(st.g,last.k)>CAL.end)body.push($('p',{class:'base',style:'margin:8px 0 0',text:'The last '+st.g+' is not over: it holds data through '+fullDay(CAL.end)+'.'}));
  // how the buckets combine into the whole period: calculated both ways, so the difference is a fact
  const vals=cur.map(x=>x.v).filter(v=>v!=null);
  if(vals.length>1){const sum=vals.reduce((a,b)=>a+b,0),avg=sum/vals.length,nn=vals.length+' '+st.g+' values';let t;
    if(!m.base)t='The whole period is recalculated from the inputs: '+fmt(total)+'. Averaging the '+nn+' would give '+fmt(avg)+'.';
    else if(m.sem==='stock')t='A level is read at the end of the period: '+fmt(total)+'. Adding the '+nn+' would give '+fmt(sum)+'.';
    else if(m.c.kind==='set')t='Each one is counted once over the whole period: '+fmt(total)+'. Adding the '+nn+' would give '+fmt(sum)+', which counts the same ones again.';
    else t='The '+nn+' add up to the whole period: '+fmt(sum)+'.';
    body.push($('div',{class:'callout',style:'margin-top:10px',text:t}));}
  out.append(card('Over time','By '+st.g+(Object.keys(st.filt).length?', filtered':'')+'. Hover for the values.',body));
  if(st.by){const dim=MX.dim[st.by],a=mBy(m,st.r,st.by,st.filt),b=st.cr?mBy(m,st.cr,st.by,st.filt):new Map();
    const add=m.base&&m.c.kind!=='set',rows=[...a.entries()].map(([k,v])=>({k,v,w:b.has(k)?b.get(k):null})).sort((x,y)=>(y.v==null?-Infinity:y.v)-(x.v==null?-Infinity:x.v));
    const mx=Math.max(...rows.map(x=>Math.abs(x.v||0)),1e-9),tb=$('table',{class:'lt'}),bd=$('tbody');
    tb.innerHTML='<thead><tr><th class="tx">'+esc(dim.name)+'</th><th>'+esc(m.name)+'</th><th class="tx"></th>'+(add?'<th>Share</th>':'')+(st.cr?'<th>'+esc(cap(CMPLAB[st.cmp]))+'</th><th>Change</th>':'')+'</tr></thead>';
    rows.slice(0,60).forEach(x=>{const tr=$('tr',{title:'Keep only '+dimLabel(st.by,x.k)});
      tr.append($('td',{class:'tx',text:dimLabel(st.by,x.k)}),$('td',{text:fmt(x.v)}),
        $('td',{class:'tx',style:'width:28%'},[$('div',{class:'mt'},[$('div',{class:'mf',style:'width:'+(Math.abs(x.v||0)/mx*100).toFixed(1)+'%'})])]));
      if(add)tr.append($('td',{text:total?pct(x.v/total):'—'}));
      if(st.cr)tr.append($('td',{text:fmt(x.w)}),$('td',{},[deltaEl(mDelta(m,x.v,x.w))]));
      tr.addEventListener('click',()=>{MS.filt[st.by]=x.k;MS.by='';show(m.route);});bd.append(tr);});
    tb.append(bd);
    out.append(card('By '+dim.name.toLowerCase(),plural(rows.length,'value')+' in the period'+(rows.length>60?', the largest 60 shown':'')+'. Click one to keep only it.',
      [$('div',{class:'tw'},[tb]),!add?$('p',{class:'base',style:'margin:8px 0 0',text:'No share column: this measure is '+aggShort(m)+', so its slices do not add up to the whole.'}):null]));}
  // the buckets as a table, with the inputs of a calculated measure beside it
  const ins=m.base?[]:m.inputs.map(i=>MX.by[i]),insS=ins.map(x=>mSeries(x,st.r,st.g,st.filt));
  const tb=$('table',{class:'lt'}),bd=$('tbody');
  tb.innerHTML='<thead><tr><th class="tx">'+cap(st.g)+'</th><th>'+esc(m.name)+'</th>'+ins.map(x=>'<th>'+esc(x.name)+'</th>').join('')+(cmp?'<th>'+esc(cap(CMPLAB[st.cmp]))+'</th><th>Change</th>':'')+'</tr></thead>';
  const idx=cur.map((_,i)=>i).reverse().slice(0,40);
  idx.forEach(i=>{const x=cur[i],tr=$('tr',{style:'cursor:default'});
    tr.append($('td',{class:'tx',text:bLab(st.g,x.k)+(st.g==='day'||st.g==='week'?', '+dayOf(x.k).getFullYear():'')}),$('td',{text:fmt(x.v)}));
    ins.forEach((y,j)=>tr.append($('td',{text:mf(y,insS[j][i].v)})));
    if(cmp)tr.append($('td',{text:fmt(cmp[i]?cmp[i].v:null)}),$('td',{},[deltaEl(mDelta(m,x.v,cmp[i]?cmp[i].v:null))]));
    bd.append(tr);});
  tb.append(bd);
  out.append(card('By '+st.g,(n>40?'The latest 40 of '+n+'. ':'')+(ins.length?'Each row is recalculated from the inputs beside it.':'Newest first.'),$('div',{class:'tw'},[tb])));}

function rowsTab(m,out){const st=mState(m);out.append(readingTools(m,st,false));
  if(!m.base){const bs=m.bases.map(i=>MX.by[i]);
    out.append(card('Rows behind it','A calculated measure has no rows of its own. It stands on the rows of every base measure under it, read for the same period and filters. Click one to see its rows.',
      listTable({id:'mrows-'+m.id,items:bs,ph:'Search',onRow:b=>openObj(b,{tab:'rows'}),
        cols:[{n:'Base measure',get:b=>b.name,cell:b=>nameCell(b)},{n:'Reads',get:b=>oname(srcObj(b.source)),cell:b=>$('span',{class:srcObj(b.source).kind==='model'?'':'mono',text:oname(srcObj(b.source))})},
          {n:'Calculation',get:b=>b.expr||'SQL',cell:b=>code(b.expr||'SQL')},{n:'Value in the period',get:b=>mVal(b,st.r,st.filt),cell:b=>mf(b,mVal(b,st.r,st.filt)),num:1},
          {n:'Lines read',get:b=>rowCount(b,st.r,st.filt),num:1}]})));return;}
  const c=m.c,B=c.B,o=srcObj(m.source),fl=Object.entries(st.filt).map(([d,v])=>[c.dim[d],v]);
  const show_=B.forms?[[m.time,B.day,'day'],...Object.keys(B.dims).map(d=>[MX.dim[d].on[m.source],B.dims[d],MX.dim[d].labels]),['counted',c.val]]:B.show;
  const all=c.stock&&m.sql==null;
  const hit=[];rows:for(let i=c.n-1;i>=0;i--){const d=c.day[i];if(d<(all?-1e9:st.r[0])||d>st.r[1])continue;if(c.pre&&!c.pre[i])continue;
    for(const[a,v]of fl)if(a[i]!==v)continue rows;if(c.pred&&!c.pred(i))continue;if(B.forms&&!c.val[i])continue;hit.push(i);}
  hit.sort((x,y)=>c.day[y]-c.day[x]);
  const cut=hit.slice(0,300),rows=cut.map(i=>({v:show_.map(([,a,l])=>l==='day'?ymd(a[i]):l?(a[i]<0||l[a[i]]==null?'':l[a[i]]):a[i])}));
  out.append(card('Rows read',fm(hit.length)+' lines for '+rangeText(st.r)+(all?' and everything before it, since a level counts every change up to the end':'')+(hit.length>300?'. The newest 300 are shown.':'.'),
    [dataTable({cols:show_.map(([n,,l])=>({n,t:l==='day'?'date':l?'text':'number'})),rows,foot:fm(hit.length)+' in the period'}),
     m.sql!=null?$('p',{class:'base',style:'margin:8px 0 0',text:'A SQL measure has no single set of rows behind it: these are the rows its query returns, '+B.held+'. What the query reads is under Lineage.'})
     :$('p',{class:'base',style:'margin:8px 0 0'},['This prototype holds '+refName(o)+' '+(B.forms?'already counted '+B.counted:B.held||'row by row')+
       '. In the product these are the rows of the '+o.kind+' itself, and each opens onto the raw rows and deliveries behind it. ',link('Open '+refName(o),()=>openObj(o))])]));}

function lineageTab(m,out){const ms=bk('month',CAL.end),r1=[monBack(ms,1),ms-1],lab=fmtMon(r1[0]);
  const mcols=[{n:'Measure',get:x=>x.name,cell:x=>nameCell(x)},{n:'State',get:x=>x.rank,cell:stChip},{n:'Kind',get:x=>x.base?'Base':'Calculated'},
    {n:'Finest',get:x=>GI(x.grain),cell:x=>x.grain},{n:lab,get:x=>x.cat?x.cat.cur:null,cell:x=>x.cat?mf(x,x.cat.cur):'—',num:1}];
  if(!m.base)out.append(card('Calculated from','The measures in its formula.',listTable({id:'min-'+m.id,items:m.inputs.map(i=>MX.by[i]).filter(Boolean),ph:'Search inputs',onRow:openObj,cols:mcols})));
  const srcs=[...new Set(m.up.map(u=>u.o).filter(o=>o.kind==='dataset').map(o=>OX.src[o.src]))];
  out.append(card('Stands on','Every model and dataset between this measure and the systems the data arrives from. An open issue on any of them is an open issue here.',
    m.up.length?[listTable({id:'mup-'+m.id,items:m.up,ph:'Search',onRow:u=>openObj(u.o),
      cols:[{n:'Object',get:u=>oname(u.o),cell:u=>nameCell(u.o,u.o.kind==='dataset')},{n:'State',get:u=>u.o.rank,cell:u=>stChip(u.o)},{n:'Kind',get:u=>KIND[u.o.kind]},
        {n:'Read',get:u=>u.direct?'Directly':'Through a model'},{n:'Rows',get:u=>u.o.total,num:1},
        {n:'Covers',get:u=>u.o.lo||'',cell:u=>u.o.kind==='dataset'?span(u.o.lo,u.o.hi):'—',num:1},
        {n:'Last changed',get:u=>u.o.kind==='model'?u.o.built:u.o.last?u.o.last.run.at:'',cell:u=>u.o.kind==='model'?'built '+fAt(u.o.built):u.o.last?'delivery '+fAt(u.o.last.run.at):'—',num:1}]}),
      $('div',{class:'chips',style:'margin-top:10px'},[$('span',{class:'lbl',text:'Arrives from'}),...srcs.map(s=>$('button',{class:'tag',type:'button',text:s.name,onclick:()=>openObj(s)}))])]
    :note('Nothing: what it should be calculated on is not set up here.')));
  const dash=[...new Set([...m.dash,...m.down.flatMap(x=>x.dash)])];
  out.append(card('Used by','Measures calculated from this one, directly or through another, and the dashboards that show any of them. A change to this measure reaches all of these.',
    [m.down.length?listTable({id:'mdn-'+m.id,items:m.down,ph:'Search',onRow:openObj,cols:[...mcols.slice(0,2),{n:'Formula',get:x=>x.formula,cell:x=>code(x.formula)},mcols[4]]}):note('No measure is calculated from it.'),
     $('div',{class:'chips',style:'margin-top:10px'},[$('span',{class:'lbl',text:'Dashboards'}),...(dash.length?dash.map(dashTag):[$('span',{class:'base',text:'None'})])])]));}

function declOf(m){const L=[['name','"'+m.name+'"'],['topic',m.topic],['unit',m.unit]];
  if(m.about&&m.about.short)L.push(['short_name','"'+m.about.short+'"']);if(m.decimals)L.push(['decimals',m.decimals]);
  if(m.about)L.push(['reviewed',m.about.review],['watched_by','"'+m.about.owner+'"']);
  if(m.better)L.push(['better_when',m.better]);
  if(m.sql!=null)return'measure '+m.id+' {\n'+[...L,['reads',m.objs.join(', ')],['time_semantics',m.sem],['minimum_grain',m.grain]].map(([k,v])=>'    '+k.padEnd(16)+v).join('\n')+
    '\n    sql\n'+m.sql.split('\n').map(l=>'        '+l).join('\n')+'\n}';
  if(m.base)L.push(['from',m.source],['expression',m.expr],['time_field',m.time],['time_semantics',m.sem],['minimum_grain',m.grain],['dimensions',m.dims.join(', ')||'none']);
  else L.push(['formula',m.formula]);
  return'measure '+m.id+' {\n'+L.map(([k,v])=>'    '+k.padEnd(16)+v).join('\n')+'\n}';}
function defTab(m,out){const o=m.base?srcObj(m.source):null,ins=m.inputs.map(i=>MX.by[i]).filter(Boolean);
  const dims=m.dims.length?$('div',{class:'chips'},m.dims.map(d=>MX.dim[d]?dimTag(MX.dim[d]):$('span',{class:'tag s',text:d}))):'None';
  const tags=l=>$('div',{class:'chips'},l);
  if(m.sql!=null){out.append(card('Definition','A SQL measure: for what one calculation on one object, or a formula over other measures, cannot say. The query is configuration like any other definition, and is checked against the last build when it is saved.',
      [$('pre',{class:'cfg',text:m.sql}),$('div',{style:'margin-top:10px'},[kv([['Reads',$('div',{class:'chips'},m.objs.map(i=>srcObj(i)?objTag(srcObj(i)):$('span',{class:'tag s',text:i})))],['Returns','period, value'],
        ['Behaves as',SEM[m.sem]],['Finest grain',cap(m.grain)],['Combines as',aggText(m)],['Split by','Nothing: the query returns no dimension'],['Unit',UNIT[m.unit]],['Better when',m.better||'Not set']])])]));}
  else out.append(card('Definition',m.base?'A base measure: one calculation on the rows of one model or dataset.':'A calculated measure: a formula over other measures. What it behaves as, how fine it goes and what it can be split by are worked out from its inputs.',
    kv(m.base?[['Calculation',code(m.expr)],['Reads',srcTag(m)],['Time field',m.time],['Behaves as',SEM[m.sem]],
        ['Finest grain',cap(m.grain)+(o&&o.kind==='dataset'&&o.grain===m.grain&&m.grain!=='day'?': '+o.id+' arrives by the '+o.grain:'')],
        ['Combines as',aggText(m)],['Split by',dims],['Unit',UNIT[m.unit]],['Better when',m.better||'Not set']]
      :[['Formula',code(m.formula)],['Inputs',tags(ins.map(x=>mTag(x)))],['Behaves as',SEM[m.sem]+(ins.length?' ('+ins.map(x=>x.name+': '+(x.sem==='stock'?'level':x.sem)).join(', ')+')':'')],
        ['Finest grain',cap(m.grain)+': the coarsest of its inputs ('+ins.map(x=>x.name+' by '+x.grain).join(', ')+')'],
        ['Combines as',aggText(m)],['Split by',m.dims.length?dims:'Nothing: no dimension is shared by every input'],['Unit',UNIT[m.unit]],['Better when',m.better||'Not set']])));
  const g=$('div',{class:'two'});
  g.append($('div',{},[$('h4',{class:'lbl',text:'What others rely on'}),kv([['Name',m.name],['Unit',UNIT[m.unit]],['Behaves as',m.sem==='stock'?'Level':m.sem==='flow'?'Flow':'Flow over level'],['Finest grain',cap(m.grain)],
      ['Combines as',cap(aggShort(m))],['Split by',m.dims.map(d=>MX.dim[d]?MX.dim[d].name:d).join(', ')||'Nothing']])]),
    $('div',{},[$('h4',{class:'lbl',text:'What can change freely'}),kv(m.sql!=null?[['Reads',m.objs.join(', ')],['Query','The SQL above']]:m.base?[['Reads',m.source],['Calculation',m.expr],['Time field',m.time]]:[['Formula',m.formula]])]));
  out.append(card('Contract and implementation','Dashboards and other measures rely on the left side. A change there is checked against everything under Lineage, Used by, before it is saved. The right side can change without touching them.',g));
  out.append(cfgCard(m,declOf(m),[act('Edit definition',()=>measureEditor(m))]));}

/* ---------------- manage: edit or add, checked and previewed as you type ---------------- */
function measureEditor(m){
  const first=O.models[0],d0=m?{name:m.name,kind:m.sql!=null?'sql':m.base?'base':'calc',sql:m.sql,source:m.source,expr:m.expr,time:m.time,sem:m.sem,grain:m.grain,dims:new Set(m.dims),formula:m.formula||''}
    :{name:'',kind:'base',source:first.id,expr:'count()',time:first.cols.find(c=>/date|_at$|^at$|started|period|seen/.test(c))||first.cols[0],sem:'flow',grain:'day',dims:new Set(),formula:''};
  if(!d0.source){d0.source=first.id;d0.expr='count()';d0.time=first.cols[0];d0.sem='flow';d0.grain='day';}
  const d=d0,form=$('div',{class:'form'}),outEl=$('div',{class:'grid',style:'gap:9px'}),res=$('div',{style:'margin-top:10px'});
  const fld=(l,el)=>{const id='f-'+Math.random().toString(36).slice(2,8);el.id=id;return $('label',{for:id},[l,el]);};
  const inp=(k,ph)=>{const e=$('input',{type:'text',value:d[k]||'',placeholder:ph||null});e.addEventListener('input',()=>{d[k]=e.value;run();});return e;};
  const sel=(k,opts,after)=>{const e=$('select');opts.forEach(([v,l])=>e.append($('option',{value:v,text:l})));e.value=d[k];
    e.addEventListener('change',()=>{d[k]=e.value;if(after)after();run();});return e;};
  function build(){form.replaceChildren();
    form.append(fld('Name',inp('name','What people will call it')),
      fld('Kind',sel('kind',[['base','One calculation on a model or a dataset'],['calc','A formula over other measures'],['sql','SQL, for what the two above cannot say']],build)));
    if(d.kind==='base'){const o=srcObj(d.source),cols=o?colsOf(o):[];
      if(o&&!cols.includes(d.time))d.time=cols[0];
      const dms=MX.dims.filter(x=>x.on[d.source]);[...d.dims].forEach(x=>{if(!dms.some(y=>y.id===x))d.dims.delete(x);});
      form.append(fld('Reads',sel('source',[...O.models.map(x=>[x.id,'model '+x.name]),...O.datasets.map(x=>[x.id,'dataset '+x.id]),...(o?[]:[[d.source,d.source+' (not set up here)']])],build)),
        fld('Calculation',inp('expr',"sum(revenue) where channel = 'Angi'")),
        $('div',{class:'hint',text:o?'Columns: '+cols.join(', '):'No columns to offer: '+d.source+' is not set up here.'}),
        fld('Time field',sel('time',cols.map(c=>[c,c]))),
        fld('Behaves as',sel('sem',[['flow','Flow: adds up over time'],['stock','Level: read at the end of the period']])),
        fld('Finest grain',sel('grain',GRAINS.map(g=>[g,cap(g)]))));
      const box=$('div',{class:'cks'});
      dms.forEach(x=>{const cb=$('input',{type:'checkbox'});cb.checked=d.dims.has(x.id);cb.addEventListener('change',()=>{cb.checked?d.dims.add(x.id):d.dims.delete(x.id);run();});
        box.append($('label',{},[cb,x.name]));});
      form.append($('div',{class:'fl'},[$('span',{text:'Can be split by'}),dms.length?box:$('span',{class:'hint',text:'No dimension is mapped onto '+d.source+'.'})]));}
    else if(d.kind==='calc'){const f=inp('formula','revenue / completed_jobs');
      const add=$('select',{'aria-label':'Insert a measure'});add.append($('option',{value:'',text:'Insert a measure…'}));
      MX.list.filter(x=>!m||x.id!==m.id).forEach(x=>add.append($('option',{value:x.id,text:x.name})));
      add.addEventListener('change',()=>{if(add.value){f.value=(f.value.trim()+' '+add.value).trim();d.formula=f.value;add.value='';run();f.focus();}});
      form.append(fld('Formula',f),fld('Measures',add),$('div',{class:'hint',text:'Measure names, numbers, + - * / and brackets. The word days is '+BUILTIN.days+'.'}));}
    else{const ta=$('textarea',{style:'min-height:150px'});ta.value=d.sql||'select date_trunc(\'day\', date) as period,\n       sum(revenue) as value\nfrom   invoice_line\ngroup  by 1';
      form.append(fld('SQL',ta),$('div',{class:'hint',text:'Must return period and value, plus one column for each dimension. It is stored as configuration like any other definition.'}));}}
  function run(){outEl.replaceChildren();res.replaceChildren();
    if(d.kind==='sql'){outEl.append($('div',{class:'callout',text:'SQL is checked by running it against the last build when it is saved: the columns it returns, the grain and the dimensions. This prototype has no database to run it on, so there is no preview.'}));return;}
    const x={id:m?m.id:'new_measure',name:d.name||'This measure',unit:m?m.unit:'count',better:m?m.better:null,draft:1,reg:MX.by};
    if(d.kind==='base')Object.assign(x,{source:d.source,expr:d.expr,time:d.time,sem:d.sem,grain:d.grain,dims:[...d.dims]});else x.formula=d.formula;
    resolve(x,MX.by,[]);
    if(!x.ok){outEl.append($('div',{class:'callout c'},[$('b',{text:'Not valid yet'}),$('ul',{class:'does',style:'margin:5px 0 0'},x.errs.map(e=>$('li',{text:e.text})))]));return;}
    outEl.append($('div',{class:'ck g'},[$('i',{text:'✓'}),$('span',{text:x.base?'Reads correctly: every column exists in '+refName(srcObj(x.source))+'.':'Reads correctly: every input exists and none of them depends on this measure.'})]));
    if(!x.base)outEl.append(kv([['Behaves as',SEM[x.sem]],['Finest grain',cap(x.grain)+', the coarsest of its inputs'],['Can be split by',x.dims.map(i=>MX.dim[i].name).join(', ')||'Nothing: no dimension is shared by every input']]));
    if(!x.live){outEl.append($('div',{class:'callout',text:x.proto}));}
    else{const ms=bk('month',CAL.end),g=GI(x.grain)>GI('month')?x.grain:'month',r=[monBack(ms,6),ms-1],a=mSeries(x,r,g),b=m&&m.live?mSeries(m,r,GI(m.grain)>GI(g)?m.grain:g):null;
      const tb=$('table',{class:'mini'});tb.innerHTML='<thead><tr><th>'+cap(g)+'</th>'+(b?'<th>Now</th>':'')+'<th>With this definition</th>'+(b?'<th>Difference</th>':'')+'</tr></thead>';
      const bd=$('tbody');let moved=0;a.forEach((p,i)=>{const was=b&&b[i]?b[i].v:null,df=b&&p.v!=null&&was!=null?p.v-was:null;if(df)moved++;
        const tr=$('tr',{style:'cursor:default'});tr.append($('td',{text:bLab(g,p.k)}));if(b)tr.append($('td',{text:mf(m,was)}));tr.append($('td',{text:mf(x,p.v)}));
        if(b)tr.append($('td',{class:df?'':'flat',text:df==null?'—':df===0?'none':(df>0?'+':'−')+mf(x,Math.abs(df))}));bd.append(tr);});
      tb.append(bd);outEl.append($('div',{class:'tw0'},[tb]));
      if(x.c&&x.c.notes.length)outEl.append($('div',{class:'callout c',text:x.c.notes.join(' ')}));
      if(b)outEl.append($('div',{class:'base',text:moved?'The numbers change in '+moved+' of the last '+a.length+' '+g+'s.':'The numbers are the same for the last '+a.length+' '+g+'s.'}));}
    if(m){const lost=m.dims.filter(i=>!x.dims.includes(i)).map(i=>MX.dim[i].name),ch=[];
      if(lost.length)ch.push('can no longer be split by '+lost.join(', '));
      if(x.grain!==m.grain)ch.push('finest grain '+m.grain+' becomes '+x.grain);
      if(x.sem!==m.sem)ch.push('behaves as a '+(x.sem==='stock'?'level':x.sem)+' instead of a '+(m.sem==='stock'?'level':m.sem));
      const dash=[...new Set([...m.dash,...m.down.flatMap(y=>y.dash)])],use=plural(m.down.length,'measure')+' and '+plural(dash.length,'dashboard');
      outEl.append($('div',{class:'callout'+(ch.length&&(m.down.length||dash.length)?' c':'')},[
        $('b',{text:ch.length?'Changes what others rely on':'What others rely on stays the same'}),
        $('div',{text:ch.length?cap(ch.join('; '))+'. '+cap(use)+' use this measure and are re-checked before it is saved.':'Only the calculation changes. '+cap(use)+' pick up the new numbers.'}),
        m.down.length||dash.length?$('div',{class:'chips',style:'margin-top:6px'},[...m.down.map(y=>mTag(y)),...dash.map(dashTag)]):null]));}}
  const go=$('button',{class:'btn sm pri',type:'button',text:'Validate and save',onclick:()=>res.replaceChildren($('div',{class:'callout',
    text:'Not applied: this prototype reads a fixed snapshot. In the product the definition is saved as a local change'+(m&&m.cfg.pack?' over pack '+m.cfg.pack:'')+', written to the change log with your name and the time, and every period is recalculated.'}))});
  drawer($('h3',{text:m?'Edit definition':'Add a measure'}),$('div',{class:'sub',text:m?m.name+' · '+m.id:'A calculation on a model, a dataset, or other measures'}),
    sec('Definition',form),sec('Checked as you type',outEl),$('div',{class:'acts',style:'margin:0'},[go,$('button',{class:'btn sm',type:'button',text:'Cancel',onclick:closeDr})]),res);
  build();run();}
function retireMeasure(m){const dash=[...new Set([...m.dash,...m.down.flatMap(y=>y.dash)])];
  actionDrawer({title:'Retire '+m.name,sub:m.id,verb:'Retire',
    extra:sec('Uses it',m.down.length||dash.length?$('div',{class:'chips'},[...m.down.map(y=>mTag(y)),...dash.map(dashTag)]):note('Nothing uses it.')),
    does:[m.down.length||dash.length?'Cannot be retired while '+plural(m.down.length,'measure')+' and '+plural(dash.length,'dashboard')+' use it. Each has to be changed or retired first.':'Removes it from the catalog. Its definition stays in the change log and can be restored.',
      m.cfg.pack?'It comes from pack '+m.cfg.pack+', so retiring it is kept as a local change and survives a pack update.':null].filter(Boolean)});}

/* ---------------- catalog: dimensions ---------------- */
V.dimensions={t:'Dimensions',data:1,head:listHead('Dimensions',()=>plural(MX.dims.length,'way')+' to split a measure, each defined once and mapped onto columns',[act('Add a dimension',()=>dimDrawer(null),'pri')]),build(){
  return card('','',listTable({id:'dimensions',items:MX.dims,ph:'Search dimensions',onRow:openObj,
    cols:[{n:'Dimension',get:d=>d.name,cell:d=>nameCell(d)},{n:'State',get:d=>d.issues.length,cell:stChip},{n:'Values',get:d=>d.labels.length,num:1},
      {n:'Mapped onto',get:d=>Object.keys(d.on).length,cell:d=>plural(Object.keys(d.on).length,'object'),num:1},{n:'Measures',get:d=>d.measures.length,num:1},
      {n:'Origin',get:d=>d.cfg.pack?'Pack':'Local'},{n:'Last changed',get:d=>d.cfg.changes.length?d.cfg.changes[d.cfg.changes.length-1].at:'',cell:d=>d.cfg.changes.length?fAt(d.cfg.changes[d.cfg.changes.length-1].at):'—',num:1}]}));}};
function dimDrawer(d,o){actionDrawer({title:d?'Map '+d.name+' onto another object':'Add a dimension',sub:d?d.id:'A named way to split measures',verb:d?'Check and save':'Create',
  fields:d?[{l:'Object',v:'model '+O.models[0].name,opts:[...O.models.map(x=>'model '+x.name),...O.datasets.map(x=>'dataset '+x.id)]},{l:'Column',v:'',ph:'A column of that object, or model.column to reach it through a model'}]
    :[{l:'Name',v:''},{l:'Object',v:'model '+O.models[0].name,opts:[...O.models.map(x=>'model '+x.name),...O.datasets.map(x=>'dataset '+x.id)]},{l:'Column',v:''}],
  does:[d?'Measures on that object can then be split by '+d.name+', once the dimension is added to each definition.':'Creates the dimension with one mapping. It does nothing until a measure lists it.',
    'The column is checked to exist, and its values are compared with the values this dimension already has.']});}
PAGE.dimension={data:1,nav:()=>'dimensions',
  head:d=>pageHead({crumb:['Dimensions','dimensions'],kind:'Dimension',title:d.name,o:d,acts:[act('Map onto another object',()=>dimDrawer(d))]}),
  build(d){const out=$('div',{class:'grid'}),maps=Object.entries(d.on).map(([oid,col])=>({o:srcObj(oid),oid,col,how:(d.how||{})[oid]}));
    const head=$('div',{class:'c'},[$('p',{class:'lead',text:d.desc}),facts([['Values',fm(d.labels.length)],['Mapped onto',plural(maps.length,'object')],['Splits',plural(d.measures.length,'measure')]])]);
    if(d.errs.length)head.append($('div',{class:'callout c',style:'margin-top:10px'},[$('ul',{class:'does',style:'margin:0'},d.errs.map(t=>$('li',{text:t})))]));
    out.append(head);
    out.append(card('Mapped onto','One column per object. A measure can be split by this dimension only if the object it reads is listed here.',
      listTable({id:'dmap-'+d.id,items:maps,ph:'Search',onRow:x=>x.o&&openObj(x.o),
        cols:[{n:'Object',get:x=>x.o?oname(x.o):x.oid,cell:x=>x.o?nameCell(x.o,x.o.kind==='dataset'):x.oid},{n:'Kind',get:x=>x.o?KIND[x.o.kind]:'Not set up'},
          {n:'Column',get:x=>x.col,cell:x=>code(x.col)},{n:'Note',get:x=>x.how||'',cell:x=>x.how||'·'},
          {n:'Measures using it there',get:x=>d.measures.filter(m=>m.base&&m.source===x.oid).length,num:1}]})));
    // values, counted on the first object this prototype holds row by row
    const hold=maps.find(x=>MX.bind[x.oid]&&MX.bind[x.oid].dims[d.id]&&!MX.bind[x.oid].forms&&!MX.bind[x.oid].pre),cnt=new Map();
    if(hold){const a=MX.bind[hold.oid].dims[d.id];for(let i=0;i<a.length;i++)cnt.set(a[i],(cnt.get(a[i])||0)+1);}
    const vals=d.labels.map((l,i)=>({v:hold?[l,cnt.get(i)||0]:[l]}));if(hold&&cnt.get(-1))vals.push({v:['',cnt.get(-1)]});
    out.append(card('Values','Read from the mapped columns, not typed in here.'+(hold?' The count is of rows in '+refName(hold.o)+'.':''),
      dataTable({cols:hold?[{n:d.name,t:'text'},{n:'Rows in '+oname(hold.o),t:'number'}]:[{n:d.name,t:'text'}],rows:vals})));
    out.append(card('Measures that can be split by it','',listTable({id:'dms-'+d.id,items:d.measures,ph:'Search measures',onRow:openObj,
      cols:[{n:'Measure',get:m=>m.name,cell:m=>nameCell(m)},{n:'State',get:m=>m.rank,cell:stChip},{n:'Kind',get:m=>m.base?'Base':'Calculated'},{n:'Topic',get:m=>topicOf(m)[1]}]})));
    out.append(cfgCard(d,'dimension '+d.id+' {\n    name      "'+d.name+'"\n'+maps.map(x=>'    on        '+x.oid.padEnd(14)+' '+x.col).join('\n')+'\n}',[act('Map onto another object',()=>dimDrawer(d))]));
    return out;}};

/* shown under every dashboard: what it declares it shows */
