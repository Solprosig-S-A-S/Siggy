BEGIN;
create function public.check_colmena_totals() returns trigger
language plpgsql set search_path='' as $$
declare
  base text;
  v text;
  amounts numeric[] := '{}';
  available numeric;
begin
  if new.details->>'origin'='direct' then return new; end if;
  begin
    base := (new.details->>'formatSnapshot')::jsonb->>'base';
  exception when invalid_text_representation then base:=null;
  end;
  if lower(btrim(coalesce(nullif(base,''),new.issuer,''))) <> 'colmena' then return new; end if;
  foreach v in array array[new.details->>'requested',new.details->>'done',new.details->>'remaining'] loop
    v:=nullif(replace(btrim(v),',','.'),'');
    if v !~ '^[0-9]{1,9}([.][0-9]{1,6})?$' then
      raise exception 'Revisa las cantidades de Colmena. Usa números no negativos.';
    end if;
    amounts:=array_append(amounts,v::numeric);
  end loop;
  if amounts[2]>amounts[1] or amounts[3]>amounts[1] or amounts[2]+amounts[3]<>amounts[1] then
    raise exception 'Las cantidades solicitadas, ejecutadas y pendientes de Colmena no coinciden.';
  end if;
  available:=coalesce(amounts[3],amounts[1]-coalesce(amounts[2],0));
  if new.minutes>round(available*60) then
    raise exception 'Las horas a programar superan el saldo de Colmena.';
  end if;
  return new;
end $$;
revoke all on function public.check_colmena_totals() from public,anon,authenticated;
create trigger check_colmena_totals before insert or update of minutes,details,issuer,needs_review
on public.arl_intake for each row execute function public.check_colmena_totals();

-- La RPC ya marcó la versión devuelta como reemplazada. El error revierte ambas escrituras.
create function public.check_assignment_resubmission() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if exists (
    select 1 from public.assignment_proofs a
    join storage.objects x on x.bucket_id='assignment-proofs' and x.name=a.path
    join storage.objects y on y.bucket_id=x.bucket_id and y.name=new.path
    where a.event_id=new.event_id and a.worker_id=new.worker_id and a.title=new.title
      and a.status='returned'
      and nullif(coalesce(x.metadata->>'eTag',x.metadata->>'etag'),'')=coalesce(y.metadata->>'eTag',y.metadata->>'etag')
  ) then
    raise exception 'Este archivo ya fue devuelto. Adjunta la versión corregida.';
  end if;
  return new;
end $$;
revoke all on function public.check_assignment_resubmission() from public,anon,authenticated;
create trigger check_assignment_resubmission before insert on public.assignment_proofs
for each row execute function public.check_assignment_resubmission();
COMMIT;
