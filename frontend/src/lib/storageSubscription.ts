export function storageSubscription(key: string, eventName: string) {
  return (onChange: () => void): (() => void) => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === key) onChange();
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener(eventName, onChange);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(eventName, onChange);
    };
  };
}
