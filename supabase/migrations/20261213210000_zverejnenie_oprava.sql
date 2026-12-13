-- ============================================================================
-- ABC DVERE – OPRAVA ZVEREJNENIA CIEN
-- Supabase má pri požiadavkách z internetu zapnutú poistku (safeupdate), ktorá odmietne zmazať
-- celú tabuľku bez podmienky. Zverejnenie takto vyprázdňovalo návrh, preto zlyhalo.
-- Mení sa len jedna funkcia, údaje ostávajú.
-- ============================================================================

-- Z návrhu spraví novú verziu. p.navrh = zmeny, ktoré si správca naozaj pozrel.
create or replace function public.sprava_web_zverejni(p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_cislo int;
  v_navrh jsonb;
  v_upravy jsonb;
begin
  perform interne.over_spravcu();
  perform 1 from interne.web_zostavenie for update;
  v_cislo := interne.web_cislo();
  v_navrh := interne.web_navrh_vsetko();
  if v_navrh = '{}' then return jsonb_build_object('vysledok', 'nic'); end if;
  if v_navrh is distinct from p -> 'navrh' or v_cislo is distinct from (p -> 'cislo')::int then
    return jsonb_build_object('vysledok', 'medzitym');
  end if;
  select coalesce(jsonb_object_agg(x.key, x.value), '{}') into v_upravy
  from jsonb_each(interne.web_upravy(v_cislo) || v_navrh) x where x.value <> 'null';
  insert into interne.web_verzie (cislo, kedy, kto, popis, upravy)
  values (v_cislo + 1, interne.teraz(), auth.uid(), coalesce(interne.text_pola(p, 'popis', 400), ''), v_upravy);
  -- Podmienka „where 1 = 1“ je nutná: mazanie bez podmienky Supabase pri požiadavkách z internetu odmietne.
  delete from interne.web_navrh where 1 = 1;
  perform interne.web_zostav();
  return jsonb_build_object('vysledok', 'ok', 'cislo', v_cislo + 1);
end $$;
