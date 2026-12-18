const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Názvy jídel i recenze pocházejí zvenku, proto vše vkládané do HTML projde tudy. */
export const esc = (value: string | number): string => String(value).replace(/[&<>"']/g, (c) => entities[c]!);
