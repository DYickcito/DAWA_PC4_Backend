import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.join(__dirname, '../data');

// Asegurar que exista la carpeta data/
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const getFilePath = (filename) => path.join(DATA_DIR, filename);

const readJSON = (filename) => {
  const filePath = getFilePath(filename);
  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, JSON.stringify([]));
    return [];
  }
  try {
    const data = fs.readFileSync(filePath, 'utf-8');
    return JSON.parse(data);
  } catch (error) {
    console.error(`Error leyendo el archivo ${filename}:`, error);
    return [];
  }
};

const writeJSON = (filename, data) => {
  const filePath = getFilePath(filename);
  try {
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
    return true;
  } catch (error) {
    console.error(`Error escribiendo en el archivo ${filename}:`, error);
    return false;
  }
};

export const db = {
  getUsers: () => readJSON('users.json'),
  saveUsers: (users) => writeJSON('users.json', users),

  getTickets: () => readJSON('tickets.json'),
  saveTickets: (tickets) => writeJSON('tickets.json', tickets),

  getHistory: () => readJSON('history.json'),
  saveHistory: (history) => writeJSON('history.json', history)
};
