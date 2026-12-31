import os from 'node:os';
import { startWorker } from '../lib/reading';

// Разметка уступает процессор всему остальному: сайту, базе и другим программам.
os.setPriority(os.constants.priority.PRIORITY_LOW);
startWorker();
