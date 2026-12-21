-- Expose only the two parties and source keys, without commercial amounts.
create function public.service_work_links()
returns table(quote_id uuid,workspace_id uuid,payer uuid,beneficiary uuid)
language sql stable security definer set search_path='' as $$
  select q.id,null::uuid,coalesce(b.payer,s.payer),coalesce(b.beneficiary,s.beneficiary)
  from public.cotizaciones q left join public.service_briefs b on b.quote_id=q.id
  left join public.service_scopes s on s.quote_id=q.id
  where (b.id is not null or s.quote_id is not null)
    and public.current_app_role() in ('gerencia_general','admin_operaciones','ludica_vivencial','tecnica_higiene')
    and public.app_can_use_line(q.linea_operativa::text)
  union all
  select null::uuid,b.workspace_id,b.payer,b.beneficiary from public.service_briefs b
  where b.workspace_id is not null and public.current_app_role() in ('gerencia_general','admin_operaciones','tecnica_higiene')
  order by 1,2
$$;
revoke execute on function public.service_work_links() from public,anon;
grant execute on function public.service_work_links() to authenticated;
