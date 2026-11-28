import { AlarmStore } from './store.ts';
import { createApp } from './http.ts';
const store = new AlarmStore(process.env.TIME_DB_PATH ?? './data/time.sqlite');
const server = createApp(store, process.env.TIME_STATIC_ROOT ?? './dist');
server.listen(Number(process.env.PORT ?? 5174), process.env.HOST ?? '127.0.0.1', () => console.log(`TIME server ready on port ${process.env.PORT ?? 5174}`));
function shutdown(): void { server.close(() => { store.close(); process.exit(0); }); }
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
