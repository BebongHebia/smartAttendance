export type DatabaseDriver = 'json' | 'mysql';

export interface MysqlConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
}

export interface ServerConfigState {
  activeDriver: DatabaseDriver;
  mysql: MysqlConfig;
}
