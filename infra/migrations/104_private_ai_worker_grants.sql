begin;

-- Managed defaults may grant service_role direct table access. The expiry
-- worker only needs the existing security-definer purge function from 037.
revoke all privileges on table public.cribwise_ai_conversations,
  public.cribwise_tenancy_documents from service_role;

commit;
