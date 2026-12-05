-- Mar3y V8 | 0003 policy and foreign-key index tuning
drop policy if exists journals_insert_accountant on public.journal_entries;
create policy journals_insert_accountant on public.journal_entries
for insert to authenticated
with check (
  status = 'draft'
  and created_by = (select auth.uid())
  and public.has_org_role(organization_id, array['owner','admin','accountant'])
);

create index if not exists accounting_periods_closed_by_idx
  on public.accounting_periods(closed_by);
create index if not exists accounts_parent_account_idx
  on public.accounts(parent_account_id, organization_id);
create index if not exists audit_logs_actor_user_idx
  on public.audit_logs(actor_user_id);
create index if not exists journal_entries_period_org_idx
  on public.journal_entries(accounting_period_id, organization_id);
create index if not exists journal_entries_created_by_idx
  on public.journal_entries(created_by);
create index if not exists journal_entries_posted_by_idx
  on public.journal_entries(posted_by);
create index if not exists journal_entries_reversal_of_idx
  on public.journal_entries(reversal_of_id, organization_id);
create index if not exists journal_lines_account_org_idx
  on public.journal_lines(account_id, organization_id);
create index if not exists journal_lines_farm_org_idx
  on public.journal_lines(farm_id, organization_id);
create index if not exists journal_lines_entry_org_idx
  on public.journal_lines(journal_entry_id, organization_id);
create index if not exists journal_lines_shed_farm_org_idx
  on public.journal_lines(shed_id, farm_id, organization_id);
create index if not exists organizations_created_by_idx
  on public.organizations(created_by);
create index if not exists sheds_farm_org_idx
  on public.sheds(farm_id, organization_id);
