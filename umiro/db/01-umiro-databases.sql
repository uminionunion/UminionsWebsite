-- umiRO: runs once, the first time the MariaDB volume is created (MariaDB's /docker-entrypoint-initdb.d).
-- Makes the seven databases and lets the "umiro" user (MARIADB_USER in docker-compose.umiro.yml) use only them.
-- The game worlds create the tables on their first start. The umiro-db-setup service runs this again at every start, so a
-- database added by a later update is made on a server that already has the others (every line is safe to run twice).
CREATE DATABASE IF NOT EXISTS umiro_login CHARACTER SET utf8mb4;
CREATE DATABASE IF NOT EXISTS umiro_odin CHARACTER SET utf8mb4;
CREATE DATABASE IF NOT EXISTS umiro_loki CHARACTER SET utf8mb4;
CREATE DATABASE IF NOT EXISTS umiro_salem CHARACTER SET utf8mb4;
CREATE DATABASE IF NOT EXISTS umiro_odinre CHARACTER SET utf8mb4; -- Athena's renewal server (OneeeMorePatchhh)
CREATE DATABASE IF NOT EXISTS umiro_aro CHARACTER SET utf8mb4; -- aRO, a copy of Salem's Server (2026-12-31)
CREATE DATABASE IF NOT EXISTS umiro_scholah CHARACTER SET utf8mb4; -- ScholahRO, a copy of Salem's Server (2026-12-31)
GRANT ALL PRIVILEGES ON umiro_login.* TO 'umiro'@'%';
GRANT ALL PRIVILEGES ON umiro_odin.* TO 'umiro'@'%';
GRANT ALL PRIVILEGES ON umiro_loki.* TO 'umiro'@'%';
GRANT ALL PRIVILEGES ON umiro_salem.* TO 'umiro'@'%';
GRANT ALL PRIVILEGES ON umiro_odinre.* TO 'umiro'@'%';
GRANT ALL PRIVILEGES ON umiro_aro.* TO 'umiro'@'%';
GRANT ALL PRIVILEGES ON umiro_scholah.* TO 'umiro'@'%';
FLUSH PRIVILEGES;
