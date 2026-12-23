-- Acesso mínimo ao banco (etapa 3 da segurança). Pode rodar mais de uma vez sem estragar nada.
-- Roda com o dono do banco (no Neon, neondb_owner): as regras para tabelas novas valem para as que ele criar. Não cria senha: os usuários de login são criados no painel do Neon
-- (Roles > New role) com os nomes nexo_app e nexo_backup, e este arquivo só dá a cada um o que ele precisa.
--
--  nexo_app     o sistema no dia a dia: lê e grava dados, mas não cria, altera nem apaga tabelas.
--  nexo_backup  o backup diário: só lê.
--  neondb_owner continua sendo o dono e é quem aplica as migrations (ConnectionStrings__Migracoes).

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'nexo_app') THEN CREATE ROLE nexo_app NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'nexo_backup') THEN CREATE ROLE nexo_backup NOLOGIN; END IF;
END $$;

REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO nexo_app, nexo_backup;

-- Sistema: dados sim, estrutura não.
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO nexo_app;
GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO nexo_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO nexo_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO nexo_app;
-- O histórico de migrations o sistema só lê (quem grava é o dono, ao migrar). Num banco novo a tabela ainda não
-- existe: rode este arquivo de novo depois da primeira migration.
DO $$
BEGIN
  IF to_regclass('public."__EFMigrationsHistory"') IS NOT NULL THEN
    REVOKE INSERT, UPDATE, DELETE ON "__EFMigrationsHistory" FROM nexo_app;
  END IF;
END $$;

-- Backup: só leitura.
GRANT SELECT ON ALL TABLES IN SCHEMA public TO nexo_backup;
GRANT SELECT ON ALL SEQUENCES IN SCHEMA public TO nexo_backup;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO nexo_backup;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON SEQUENCES TO nexo_backup;
