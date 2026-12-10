begin;
create extension if not exists pgtap with schema extensions;
select plan(1);
select is((select description from public.facilities where type = 'pool'),
  'Rezerwacja całego basenu (do 6 osób). Wejście z ratownikiem. Rezerwacja torów to następny krok.', 'basen jest rezerwowany w całości');
select * from finish();
rollback;
