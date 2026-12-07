import dotenv from 'dotenv';
dotenv.config();

export default {
  development: {
    client: 'pg',
    connection: process.env.DATABASE_URL || {
      host: process.env.DB_HOST,
      port: parseInt(process.env.DB_PORT, 10),
      user: process.env.DB_USER,
      database: process.env.DB_DATABASE,
      password: process.env.DB_PASSWORD,
    },
    migrations: {
      directory: './migrations',
      tableName: 'knex_migrations'
    },
    seeds: {
      directory: './seeds'
    }
  },
  production: {
    client: 'pg',
    connection: {
        connectionString: process.env.DATABASE_URL,
        ssl: { 
            rejectUnauthorized: true, 
            ca: process.env.DB_CA_CERT 
        }
    },
    migrations: {
      directory: './migrations',
      tableName: 'knex_migrations'
    }
  }
};
