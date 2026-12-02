import { EventEmitter } from 'node:events';

export type OperationalEvent = {
  resource: 'FloodAlert' | 'Incident' | 'ResponseTeam';
  resourceId: string;
  action: 'CREATED' | 'UPDATED' | 'STATUS_CHANGED' | 'ASSIGNED' | 'AVAILABILITY_CHANGED';
};

const emitter = new EventEmitter();
emitter.setMaxListeners(100);

export function publishOperationalEvent(event: OperationalEvent): void {
  emitter.emit('operational', event);
}

export function onOperationalEvent(listener: (event: OperationalEvent) => void): () => void {
  emitter.on('operational', listener);
  return () => emitter.off('operational', listener);
}
