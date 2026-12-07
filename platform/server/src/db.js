import dotenv from 'dotenv';
import knex from 'knex';
import knexConfig from '../../knexfile.js';

dotenv.config();

const environment = process.env.NODE_ENV || 'development';
const config = knexConfig[environment];

if (!config) {
    throw new Error(`Knex configuration for environment '${environment}' not found.`);
}

const db = knex(config);

export async function withTransaction(callback) {
    return db.transaction(callback);
}

export default db;
