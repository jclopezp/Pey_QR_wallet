import { loadConfig } from '../config';
import { openDatabase } from './index';
const store = openDatabase(loadConfig().DATABASE_URL);
store.sqlite.close();
console.log('Migrations complete.');
