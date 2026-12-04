/**
 * The `expo` frontend part: an Expo (React Native) app calling the kit's API. In the
 * browser its web target runs; Metro forwards `/api` to the kit's backend, as the Vite
 * proxy does for the web frontends. The user's app source, so deliberately not localized.
 */
import { BACKEND_INGRESS_PATH } from '@builderforce/app-detect/manifest';
import type { KitPart } from '../types';
import { frontendFragment, KIT_API_PORT, KIT_WEB_PORT } from './fragments';

/** One Expo SDK's pinned set (`expo/bundledNativeModules.json` of this `expo` version). */
const PACKAGE_JSON = JSON.stringify({
  name: 'mobile',
  version: '1.0.0',
  private: true,
  main: 'index.js',
  scripts: { start: 'expo start', web: 'expo start --web', android: 'expo run:android', ios: 'expo run:ios' },
  dependencies: {
    '@expo/metro-runtime': '58.0.18',
    expo: '58.1.1',
    react: '19.3.0',
    'react-dom': '19.3.0',
    'react-native': '0.88.1',
    'react-native-web': '0.21.4',
  },
}, null, 2);

const APP_JSON = JSON.stringify({
  expo: { name: 'Starter', slug: 'starter', version: '1.0.0', platforms: ['ios', 'android', 'web'], web: { bundler: 'metro' } },
}, null, 2);

const INDEX_JS = `import { registerRootComponent } from 'expo';
import App from './App';

registerRootComponent(App);
`;

const APP_JS = `import React, { useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

// Same-origin on web: Metro forwards /api to the API service. On a device, set EXPO_PUBLIC_API_URL.
const API = process.env.EXPO_PUBLIC_API_URL ?? '${BACKEND_INGRESS_PATH}';

export default function App() {
  const [health, setHealth] = useState('checking…');
  const [items, setItems] = useState([]);
  const [note, setNote] = useState('');
  const [name, setName] = useState('');

  async function load() {
    const response = await fetch(\`\${API}/items\`);
    const body = await response.json();
    setItems(body.items);
    setNote(body.note ?? '');
  }

  useEffect(() => {
    fetch(\`\${API}/health\`)
      .then((response) => response.json())
      .then((body) => setHealth(\`\${body.status} (\${body.runtime}, \${body.storage})\`))
      .catch((error) => setHealth(\`unreachable: \${error.message}\`));
    load().catch((error) => setNote(error.message));
  }, []);

  async function add() {
    if (!name.trim()) return;
    try {
      await fetch(\`\${API}/items\`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      });
      setName('');
      await load();
    } catch (error) {
      setNote(error.message);
    }
  }

  return (
    <View style={styles.screen}>
      <Text style={styles.title}>Hello World! 🚀</Text>
      <Text>API health: {health}</Text>
      <View style={styles.row}>
        <TextInput style={styles.input} value={name} onChangeText={setName} onSubmitEditing={add} placeholder="New item" />
        <Pressable style={styles.button} onPress={add}>
          <Text style={styles.buttonText}>Add</Text>
        </Pressable>
      </View>
      {note ? <Text>{note}</Text> : null}
      <FlatList data={items} keyExtractor={(item) => String(item.id)} renderItem={({ item }) => <Text style={styles.item}>{item.name}</Text>} />
      <Text>Edit App.js to get started.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, gap: 12, padding: 24, paddingTop: 56 },
  title: { fontSize: 24, fontWeight: '700' },
  row: { flexDirection: 'row', gap: 8 },
  input: { flex: 1, borderWidth: 1, borderRadius: 8, padding: 10 },
  button: { justifyContent: 'center', borderRadius: 8, paddingHorizontal: 16, backgroundColor: '#2563eb' },
  buttonText: { color: '#ffffff', fontWeight: '600' },
  item: { paddingVertical: 6 },
});
`;

const METRO_CONFIG_JS = `const { getDefaultConfig } = require('expo/metro-config');
const http = require('node:http');

const config = getDefaultConfig(__dirname);

// The API runs as its own service (builderforce.json → services.api); the dev server
// forwards ${BACKEND_INGRESS_PATH} to it, so the web app calls a same-origin path everywhere.
config.server = {
  ...config.server,
  enhanceMiddleware: (metro) => (req, res, next) => {
    if (!req.url.startsWith('${BACKEND_INGRESS_PATH}/')) return metro(req, res, next);
    const upstream = http.request(
      { host: 'localhost', port: ${KIT_API_PORT}, path: req.url, method: req.method, headers: req.headers },
      (answer) => {
        res.writeHead(answer.statusCode ?? 502, answer.headers);
        answer.pipe(res);
      },
    );
    upstream.on('error', (error) => {
      console.error(\`API proxy failed: \${error.message}\`);
      res.statusCode = 502;
      res.end('API unreachable');
    });
    req.pipe(upstream);
  },
};

module.exports = config;
`;

export const EXPO: KitPart = {
  id: 'expo',
  kind: 'frontend',
  label: 'Expo (React Native) — mobile',
  formFactor: 'phone',
  deviceNotes: 'On a device, run `npx expo start` and open it in Expo Go, with `EXPO_PUBLIC_API_URL` set to an API address the phone can reach (ending in `/api`).',
  serviceId: 'web',
  root: '/web',
  ingress: '/',
  files: { 'package.json': PACKAGE_JSON, 'app.json': APP_JSON, 'index.js': INDEX_JS, 'App.js': APP_JS, 'metro.config.js': METRO_CONFIG_JS },
  manifest: frontendFragment({ runtime: 'expo', command: `npx expo start --web --port ${KIT_WEB_PORT}`, install: 'npm install', installRuntime: 'node' }),
};
