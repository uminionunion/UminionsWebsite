-- umiRO: runs once, the first time the MariaDB volume is created (MariaDB's /docker-entrypoint-initdb.d).
-- Makes the four databases and lets the "umiro" user (MARIADB_USER in docker-compose.umiro.yml) use only them.
-- The game worlds create the tables on their first start.
CREATE DATABASE IF NOT EXISTS umiro_login CHARACTER SET utf8mb4;
CREATE DATABASE IF NOT EXISTS umiro_odin CHARACTER SET utf8mb4;
CREATE DATABASE IF NOT EXISTS umiro_loki CHARACTER SET utf8mb4;
CREATE DATABASE IF NOT EXISTS umiro_salem CHARACTER SET utf8mb4;
GRANT ALL PRIVILEGES ON umiro_login.* TO 'umiro'@'%';
GRANT ALL PRIVILEGES ON umiro_odin.* TO 'umiro'@'%';
GRANT ALL PRIVILEGES ON umiro_loki.* TO 'umiro'@'%';
GRANT ALL PRIVILEGES ON umiro_salem.* TO 'umiro'@'%';
FLUSH PRIVILEGES;
