-- Poprawka: `alter default privileges ... in schema public revoke ... from public` NIE usuwa
-- wbudowanego, globalnego EXECUTE dla PUBLIC na nowych funkcjach (uprawnienia per schemat tylko
-- dokładają się do globalnych). Bez tej poprawki każda nowa funkcja RPC była wywoływalna przez
-- każdego – wykrył to test pgTAP („użytkownik nie może sam potwierdzić płatności”).
alter default privileges for role postgres revoke execute on functions from public;
