import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createModule, maxNoteCharacters, moduleId } from '../src/index.js';

const firstGame = 'a'.repeat(64);
const secondGame = 'b'.repeat(64);
const context = (gameId = firstGame, language = 'es') => ({
  surface: 'game', gameId, language, selection: [], capabilities: [], connected: false,
});
const settingsContext = (language = 'es') => ({ surface: 'settings', language, selection: [], capabilities: [], connected: false });
const playingContext = (gameId = firstGame, language = 'es') => ({
  ...context(gameId, language), surface: 'emulation', session: { id: 'session-1', generation: 1 },
});
const choices = { systemButton: false, gameCover: true, gameSettings: false };
const copy = value => structuredClone(value);
const field = panel => panel.fields.find(item => item.id === 'note');
const action = (panel, name) => panel.actions.find(item => item.actionId === name);
const submit = (panel, name, note, extra = {}) => ({ ...action(panel, name).payload, note, ...extra });
const submitSettings = (panel, value) => ({ ...action(panel, 'save-settings').payload, ...value });
const checkboxValues = panel => Object.fromEntries(panel.fields.map(item => [item.id, item.initial]));

function fixture() {
  const documents = new Map();
  const writes = [];
  const hookState = { available: true, fail: false, rows: new Map(), writes: [] };
  const host = {
    hooks: {
      async status() { return [{ provider: 'nelkano.control-editor', hook: 'system-buttons', available: hookState.available }]; },
      async list(provider, hook) {
        assert.equal(provider, 'nelkano.control-editor');
        assert.equal(hook, 'system-buttons');
        if (!hookState.available || hookState.fail) throw Error('hook-unavailable');
        return copy([...hookState.rows.values()]);
      },
      async contribute(provider, hook, id, value) {
        assert.equal(provider, 'nelkano.control-editor');
        assert.equal(hook, 'system-buttons');
        if (!hookState.available || hookState.fail) throw Error('hook-unavailable');
        const row = { author: 'test-author', moduleId, id, value: copy(value) };
        hookState.rows.set(id, row);
        hookState.writes.push(copy(row));
        return true;
      },
    },
    storage: {
      async read(key) {
        assert.match(key, /^[a-zA-Z0-9_-]{1,128}$/);
        return copy(documents.get(key) ?? { revision: 0, value: null });
      },
      async compareAndSwap(key, revision, value) {
        assert.match(key, /^[a-zA-Z0-9_-]{1,128}$/);
        const current = documents.get(key) ?? { revision: 0, value: null };
        if (current.revision !== revision) return false;
        assert.ok(Buffer.byteLength(JSON.stringify(value)) <= 96 * 1024);
        documents.set(key, { revision: revision + 1, value: copy(value) });
        writes.push({ key, revision, value: copy(value) });
        return true;
      },
    },
  };
  return {
    host, documents, writes, hookState,
    async instance() {
      const module = createModule(host);
      await module.activate();
      return module;
    },
  };
}

test('manifest declares public storage and optional editor hooks without changing identity or version', async () => {
  const manifest = JSON.parse(await readFile(new URL('../manifest.json', import.meta.url), 'utf8'));
  assert.equal(manifest.id, moduleId);
  assert.equal(manifest.name, 'Notas');
  assert.equal(manifest.version, '0.1.0');
  assert.equal(manifest.sdkVersion, '0.2.0');
  assert.equal(manifest.bundledByDefault, false);
  assert.deepEqual(manifest.platforms, ['android', 'jvm-desktop']);
  assert.deepEqual(manifest.capabilities, ['storage.private.cas', 'modules.hooks']);
  assert.deepEqual(manifest.dependencies, []);
  assert.deepEqual(manifest.files, ['src/index.js', 'assets/notes.png']);
  assert.deepEqual(manifest.consumes, [{ provider: 'nelkano.control-editor', hook: 'system-buttons', version: '1.0.0', optional: true }]);
});

test('game action and form use localized public components and the original game context', async () => {
  const f = fixture(), module = await f.instance();
  assert.equal((await module.contributions(context()))[0].label, 'Notas');
  const [button] = await module.contributions(context(firstGame, 'en-US'));
  assert.equal(button.label, 'Notes');
  assert.equal(button.slot, 'GAME_HEADER_ACTION');
  assert.deepEqual(button.payload, { gameId: firstGame });
  const panel = await module.dispatch('open', button.payload, context(firstGame, 'en'));
  assert.equal(panel.title, 'Notes');
  assert.equal(panel.kind, 'panel');
  assert.equal(panel.layout, 'form');
  assert.equal(panel.dismissAction, 'close');
  assert.equal(field(panel).kind, 'text');
  assert.equal(field(panel).multiline, true);
  assert.equal(field(panel).initial, '');
  assert.equal(action(panel, 'save').placement, 'footer');
  assert.equal(action(panel, 'close').submitFields, false);
  assert.equal(action(panel, 'delete'), undefined);
  assert.equal(f.writes.length, 0);
});

test('two games keep separate notes and a new module instance reads persisted text', async () => {
  const f = fixture(), module = await f.instance();
  const first = await module.dispatch('open', {}, context());
  const note = 'Camino al norte.\nPendiente: hablar con Ana.  ';
  assert.deepEqual(await module.dispatch('save', submit(first, 'save', note), context()), { kind: 'close-panel' });
  const second = await module.dispatch('open', {}, context(secondGame));
  assert.equal(field(second).initial, '');
  await module.dispatch('save', submit(second, 'save', 'Otra aventura'), context(secondGame));
  await module.deactivate();
  const reloaded = await f.instance();
  assert.equal(field(await reloaded.dispatch('open', {}, context())).initial, note);
  assert.equal(field(await reloaded.dispatch('open', {}, context(secondGame))).initial, 'Otra aventura');
  assert.equal(f.documents.size, 2);
});

test('close discards an unsubmitted draft and never changes saved text', async () => {
  const f = fixture(), module = await f.instance();
  const panel = await module.dispatch('open', {}, context());
  await module.dispatch('save', submit(panel, 'save', 'Guardado'), context());
  await module.dispatch('open', {}, context());
  const writesBefore = f.writes.length;
  assert.deepEqual(await module.dispatch('close', { note: 'Borrador sin guardar' }, context()), { kind: 'close-panel' });
  assert.equal(f.writes.length, writesBefore);
  assert.equal(field(await module.dispatch('open', {}, context())).initial, 'Guardado');
});

test('delete is offered only for a saved note and requires native confirmation', async () => {
  const f = fixture(), module = await f.instance();
  let panel = await module.dispatch('open', {}, context());
  await module.dispatch('save', submit(panel, 'save', 'Pista'), context());
  panel = await module.dispatch('open', {}, context());
  assert.equal(action(panel, 'delete').confirm, true);
  await assert.rejects(module.dispatch('delete', submit(panel, 'delete', 'Pista'), context()), /Confirma el borrado/);
  assert.equal(field(await module.dispatch('open', {}, context())).initial, 'Pista');
  assert.equal(f.writes.length, 1);
  assert.deepEqual(await module.dispatch('delete', submit(panel, 'delete', 'Pista', { confirmed: true }), context()), { kind: 'close-panel' });
  panel = await module.dispatch('open', {}, context());
  assert.equal(field(panel).initial, '');
  assert.equal(action(panel, 'delete'), undefined);
  assert.equal(action(panel, 'save').payload.revision, 2);
  await module.dispatch('save', submit(panel, 'save', 'Nota nueva'), context());
  assert.equal(field(await module.dispatch('open', {}, context())).initial, 'Nota nueva');
});

test('empty notes and more than 4000 Unicode characters are rejected without writes', async () => {
  const f = fixture(), module = await f.instance();
  const panel = await module.dispatch('open', {}, context());
  for (const note of ['', '  \n\t']) {
    await assert.rejects(module.dispatch('save', submit(panel, 'save', note), context()), /Escribe una nota/);
  }
  await assert.rejects(module.dispatch('save', submit(panel, 'save', 'x'.repeat(maxNoteCharacters + 1)), context()), /4000 caracteres/);
  assert.equal(f.writes.length, 0);
  const unicode = '🎮'.repeat(maxNoteCharacters);
  await module.dispatch('save', submit(panel, 'save', unicode), context());
  assert.equal(field(await module.dispatch('open', {}, context())).initial, unicode);
});

test('a concurrent save preserves both the saved note and the losing draft without a blind retry', async () => {
  const f = fixture(), first = await f.instance(), second = await f.instance();
  const firstPanel = await first.dispatch('open', {}, context());
  const secondPanel = await second.dispatch('open', {}, context());
  await first.dispatch('save', submit(firstPanel, 'save', 'Versión guardada'), context());
  const conflict = await second.dispatch('save', submit(secondPanel, 'save', 'Mi borrador\npendiente'), context());
  assert.match(conflict.text, /cambió.*borrador/);
  assert.equal(conflict.id, secondPanel.id);
  assert.equal(field(conflict).initial, 'Mi borrador\npendiente');
  assert.equal(action(conflict, 'save').enabled, false);
  assert.equal(action(conflict, 'save').payload.revision, 0);
  assert.equal(action(conflict, 'delete').enabled, false);
  assert.equal(field(await first.dispatch('open', {}, context())).initial, 'Versión guardada');
  const again = await second.dispatch('save', submit(conflict, 'save', 'Mi borrador\npendiente'), context());
  assert.equal(action(again, 'save').enabled, false);
  assert.equal(f.writes.length, 1);
});

test('a concurrent edit or deletion blocks stale deletion and keeps its draft', async () => {
  const f = fixture(), first = await f.instance(), second = await f.instance();
  let panel = await first.dispatch('open', {}, context());
  await first.dispatch('save', submit(panel, 'save', 'Original'), context());
  const stale = await second.dispatch('open', {}, context());
  panel = await first.dispatch('open', {}, context());
  await first.dispatch('save', submit(panel, 'save', 'Más reciente'), context());
  const conflict = await second.dispatch('delete', submit(stale, 'delete', 'Edición local', { confirmed: true }), context());
  assert.equal(field(conflict).initial, 'Edición local');
  assert.equal(action(conflict, 'save').enabled, false);
  assert.equal(field(await first.dispatch('open', {}, context())).initial, 'Más reciente');
  const beforeDelete = await second.dispatch('open', {}, context());
  panel = await first.dispatch('open', {}, context());
  await first.dispatch('delete', submit(panel, 'delete', 'Más reciente', { confirmed: true }), context());
  const removed = await second.dispatch('save', submit(beforeDelete, 'save', 'No resucitar sin revisar'), context());
  assert.equal(field(removed).initial, 'No resucitar sin revisar');
  assert.equal(action(removed, 'delete'), undefined);
  assert.equal(f.writes.length, 3);
});

test('missing, stale and unsafe contexts cannot write or cross game identities', async () => {
  const f = fixture(), module = await f.instance();
  for (const c of [{ surface: 'game' }, context(''), context('x'.repeat(128))]) {
    assert.deepEqual(await module.contributions(c), []);
    await assert.rejects(module.dispatch('open', {}, c), /ficha de un juego/);
  }
  const panel = await module.dispatch('open', {}, context());
  await assert.rejects(module.dispatch('open', {}, settingsContext()), /ficha de un juego/);
  await assert.rejects(module.dispatch('open', { gameId: firstGame }, context(secondGame)), /otro juego/);
  await assert.rejects(module.dispatch('save', submit(panel, 'save', 'No mezclar juegos'), context(secondGame)), /otro juego/);
  await assert.rejects(module.dispatch('save', { gameId: firstGame, revision: -1, note: 'No guardar' }, context()), /formulario ya no es válido/);
  const opaque = context('../game_id:1');
  const opaquePanel = await module.dispatch('open', {}, opaque);
  await module.dispatch('save', submit(opaquePanel, 'save', 'Clave escapada'), opaque);
  const literal = context('_2e__2e__2f_game_id_3a_1');
  assert.equal(field(await module.dispatch('open', {}, literal)).initial, '');
  assert.equal(f.writes.length, 1);
  assert.ok(!f.writes[0].key.includes('/') && !f.writes[0].key.includes('.'));
  await module.deactivate();
  assert.deepEqual(await module.contributions(context()), []);
  await assert.rejects(module.dispatch('open', {}, context()), /Activa el módulo/);
  assert.deepEqual(await module.dispatch('close'), { kind: 'close-panel' });
});

test('read/write failures and corrupted documents give understandable errors without replacing stored data', async () => {
  const f = fixture(), module = await f.instance();
  const panel = await module.dispatch('open', {}, context());
  f.host.storage.compareAndSwap = async () => { throw new Error('native-database-secret-detail'); };
  await assert.rejects(module.dispatch('save', submit(panel, 'save', 'Mi texto'), context()), /No se pudo acceder a la nota/);
  assert.equal(f.writes.length, 0);
  f.documents.set('note-v1-' + firstGame, { revision: 1, value: { schemaVersion: 99, note: 'keep' } });
  await assert.rejects(module.dispatch('open', {}, context(firstGame, 'en')), /saved note has not been changed/);
  assert.equal(f.documents.get('note-v1-' + firstGame).value.note, 'keep');
  assert.throws(() => createModule({}), /permiso de almacenamiento privado/);
});

test('a failed read during conflict recovery is translated and does not replace the saved note', async () => {
  const f = fixture(), module = await f.instance();
  const panel = await module.dispatch('open', {}, context());
  f.host.storage.compareAndSwap = async () => false;
  f.host.storage.read = async () => { throw new Error('private-read-detail'); };
  await assert.rejects(module.dispatch('save', submit(panel, 'save', 'Conservar borrador'), context()), /No se pudo acceder a la nota/);
  assert.equal(f.writes.length, 0);
});

test('settings stay available with three localized boolean checkboxes and the original default access', async () => {
  const f = fixture(), module = await f.instance();
  const [row] = await module.contributions(settingsContext());
  assert.equal(row.label, 'Notas');
  assert.equal(row.slot, 'SETTINGS_SECTION');
  assert.equal(row.actionId, 'open-settings');
  assert.equal(row.category, 'general');
  assert.equal(row.icon, 'assets/notes.png');
  const panel = await module.dispatch('open-settings', {}, settingsContext());
  assert.equal(panel.kind, 'panel');
  assert.equal(panel.layout, 'form');
  assert.equal(panel.dismissAction, 'close-settings');
  assert.deepEqual(panel.fields.map(item => item.label), ['Botón de sistema', 'Portada del juego', 'Ajustes del juego']);
  assert.ok(panel.fields.every(item => item.kind === 'checkbox' && typeof item.initial === 'boolean'));
  assert.deepEqual(checkboxValues(panel), choices);
  assert.deepEqual((await module.contributions(context())).map(item => item.slot), ['GAME_HEADER_ACTION']);
  assert.deepEqual(await module.contributions(playingContext()), []);
  const english = await module.dispatch('open-settings', {}, settingsContext('en'));
  assert.deepEqual(english.fields.map(item => item.label), ['System button', 'Game cover', 'Game settings']);
  assert.equal(f.writes.length, 0);
});

test('all eight settings combinations contribute exactly their selected independent accesses', async t => {
  for (let mask = 0; mask < 8; mask++) {
    await t.test(`combination ${mask}`, async () => {
      const f = fixture(), module = await f.instance();
      const selected = { systemButton: Boolean(mask & 1), gameCover: Boolean(mask & 2), gameSettings: Boolean(mask & 4) };
      const panel = await module.dispatch('open-settings', {}, settingsContext());
      assert.deepEqual(await module.dispatch('save-settings', submitSettings(panel, selected), settingsContext()), { kind: 'close-panel' });
      const cover = await module.contributions(context());
      assert.deepEqual(cover.map(item => item.slot), selected.gameCover ? ['GAME_HEADER_ACTION'] : []);
      const playing = await module.contributions(playingContext());
      assert.deepEqual(playing.map(item => item.slot), [
        ...(selected.systemButton ? ['PLAYER_SYSTEM_BUTTON'] : []),
        ...(selected.gameSettings ? ['PLAYER_MENU'] : []),
      ]);
      for (const item of [...cover, ...playing]) {
        assert.equal(item.actionId, 'open');
        assert.equal(item.icon, 'assets/notes.png');
        assert.deepEqual(item.payload, { gameId: firstGame });
      }
      const system = playing.find(item => item.slot === 'PLAYER_SYSTEM_BUTTON');
      if (system) assert.deepEqual(system.placement, {
        portrait: { x: 0.945, y: 0.34, scale: 1, visible: true },
        landscape: { x: 0.965, y: 0.34, scale: 1, visible: true },
      });
      assert.deepEqual((await module.contributions(settingsContext())).map(item => item.slot), ['SETTINGS_SECTION']);
      assert.equal(f.documents.size, 1);
      assert.equal(f.writes[0].key, 'settings-v1');
    });
  }
});

test('settings apply globally, survive a new instance and preserve pre-existing notes', async () => {
  const f = fixture(), module = await f.instance();
  const original = await module.dispatch('open', {}, context());
  await module.dispatch('save', submit(original, 'save', 'Nota anterior a los ajustes'), context());
  const panel = await module.dispatch('open-settings', {}, settingsContext());
  const selected = { systemButton: true, gameCover: false, gameSettings: true };
  await module.dispatch('save-settings', submitSettings(panel, selected), settingsContext());
  for (const gameId of [firstGame, secondGame]) {
    assert.deepEqual(await module.contributions(context(gameId)), []);
    assert.deepEqual((await module.contributions(playingContext(gameId))).map(item => item.slot), ['PLAYER_SYSTEM_BUTTON', 'PLAYER_MENU']);
  }
  await module.deactivate();
  const restarted = await f.instance();
  assert.deepEqual(checkboxValues(await restarted.dispatch('open-settings', {}, settingsContext())), selected);
  assert.deepEqual((await restarted.contributions(playingContext(secondGame))).map(item => item.slot), ['PLAYER_SYSTEM_BUTTON', 'PLAYER_MENU']);
  assert.equal(field(await restarted.dispatch('open', {}, context())).initial, 'Nota anterior a los ajustes');
  const unchangedWrites = f.writes.length;
  await restarted.dispatch('close-settings', { ...choices }, settingsContext());
  assert.equal(f.writes.length, unchangedWrites);
  assert.deepEqual(checkboxValues(await restarted.dispatch('open-settings', {}, settingsContext())), selected);
});

test('settings CAS conflicts preserve checkbox drafts and do not replace concurrent choices', async () => {
  const f = fixture(), first = await f.instance(), second = await f.instance();
  const original = await first.dispatch('open-settings', {}, settingsContext());
  const stale = await second.dispatch('open-settings', {}, settingsContext());
  const saved = { systemButton: true, gameCover: true, gameSettings: false };
  const draft = { systemButton: false, gameCover: false, gameSettings: true };
  await first.dispatch('save-settings', submitSettings(original, saved), settingsContext());
  const conflict = await second.dispatch('save-settings', submitSettings(stale, draft), settingsContext());
  assert.equal(conflict.id, stale.id);
  assert.match(conflict.text, /ajustes cambiaron.*selección sigue aquí/);
  assert.deepEqual(checkboxValues(conflict), draft);
  assert.equal(action(conflict, 'save-settings').enabled, false);
  assert.equal(action(conflict, 'save-settings').payload.revision, 0);
  assert.equal(action(conflict, 'close-settings').submitFields, false);
  assert.deepEqual(checkboxValues(await first.dispatch('open-settings', {}, settingsContext())), saved);
  await second.dispatch('save-settings', submitSettings(conflict, draft), settingsContext());
  assert.equal(f.writes.length, 1);
  assert.deepEqual((await second.contributions(playingContext())).map(item => item.slot), ['PLAYER_SYSTEM_BUTTON']);
});

test('checkbox payloads must be booleans and settings actions cannot alter a game note', async () => {
  const f = fixture(), module = await f.instance();
  const panel = await module.dispatch('open-settings', {}, settingsContext());
  for (const bad of [undefined, null, 'true', 'false', 1, 0]) {
    await assert.rejects(module.dispatch('save-settings', submitSettings(panel, { ...choices, systemButton: bad }), settingsContext()), /mediante las casillas/);
  }
  await assert.rejects(module.dispatch('save-settings', submitSettings(panel, choices), context()), /Ajustes → Notas/);
  await assert.rejects(module.dispatch('save-settings', { ...submitSettings(panel, choices), gameId: firstGame }, settingsContext()), /Ajustes → Notas/);
  await assert.rejects(module.dispatch('save-settings', { ...submitSettings(panel, choices), note: 'No mezclar' }, settingsContext()), /Ajustes → Notas/);
  await assert.rejects(module.dispatch('save', { revision: 0, note: 'No mezclar' }, settingsContext()), /ficha de un juego/);
  assert.equal(f.writes.length, 0);
  assert.equal(f.documents.size, 0);
});

test('game details and running game accesses open the same note without requiring a session on the details screen', async () => {
  const f = fixture(), module = await f.instance();
  const settings = await module.dispatch('open-settings', {}, settingsContext());
  await module.dispatch('save-settings', submitSettings(settings, { systemButton: true, gameCover: true, gameSettings: true }), settingsContext());
  const cover = (await module.contributions(context()))[0];
  const first = await module.dispatch(cover.actionId, cover.payload, context());
  await module.dispatch('save', submit(first, 'save', 'Compartida entre accesos'), context());
  let expectedNote = 'Compartida entre accesos';
  for (const item of await module.contributions(playingContext())) {
    const panel = await module.dispatch(item.actionId, item.payload, playingContext());
    assert.equal(field(panel).initial, expectedNote);
    await module.dispatch('save', submit(panel, 'save', 'Editada durante la partida'), playingContext());
    expectedNote = 'Editada durante la partida';
  }
  assert.equal(field(await module.dispatch('open', {}, context())).initial, 'Editada durante la partida');
  for (const session of [undefined, {}, { id: '', generation: 1 }, { id: 'session', generation: -1 }]) {
    const invalid = { ...playingContext(), session };
    assert.deepEqual(await module.contributions(invalid), []);
    await assert.rejects(module.dispatch('open', {}, invalid), /ficha de un juego/);
  }
  await assert.rejects(module.dispatch('open', { gameId: firstGame }, playingContext(secondGame)), /otro juego/);
});

test('settings corruption and storage failures keep the settings row available without overwriting stored data', async () => {
  const f = fixture(), module = await f.instance();
  f.documents.set('settings-v1', { revision: 1, value: { schemaVersion: 1, ...choices, gameCover: 'true' } });
  assert.equal((await module.contributions(settingsContext())).length, 1);
  assert.deepEqual(await module.contributions(context()), []);
  await assert.rejects(module.dispatch('open-settings', {}, settingsContext()), /configuración guardada no se ha modificado/);
  f.host.storage.read = async () => { throw Error('private-read-detail'); };
  await assert.rejects(module.dispatch('open-settings', {}, settingsContext('en')), /settings could not be accessed/);
  assert.equal((await module.contributions(settingsContext())).length, 1);
  assert.equal(f.writes.length, 0);
});

test('system button registers one stable own target and hides it from the editor when unchecked', async () => {
  const f = fixture(), module = await f.instance();
  const registered = () => f.hookState.rows.get('system-notes');
  assert.deepEqual(registered().value.systems, []);
  const target = registered().value.target;
  assert.equal(target, 'module:nelkano.notes:system-notes');
  let panel = await module.dispatch('open-settings', {}, settingsContext());
  await module.dispatch('save-settings', submitSettings(panel, { ...choices, systemButton: true }), settingsContext());
  assert.equal(Object.hasOwn(registered().value, 'systems'), false);
  assert.equal(registered().value.label, 'Notas');
  assert.equal(registered().value.icon, 'assets/notes.png');
  assert.equal(registered().value.actionId, 'open');
  const [button] = await module.contributions(playingContext());
  assert.equal('module:' + button.moduleId + ':' + button.id, target);
  assert.deepEqual(registered().value.placement, button.placement);
  const editorLayout = { [target]: { x: 0.7, y: 0.6, scale: 1.25, visible: false } };
  f.documents.set('control-layouts-v1', { revision: 3, value: copy(editorLayout) });
  panel = await module.dispatch('open-settings', {}, settingsContext());
  await module.dispatch('save-settings', submitSettings(panel, choices), settingsContext());
  assert.deepEqual(registered().value.systems, []);
  assert.deepEqual(await module.contributions(playingContext()), []);
  panel = await module.dispatch('open-settings', {}, settingsContext());
  await module.dispatch('save-settings', submitSettings(panel, { ...choices, systemButton: true }), settingsContext());
  assert.equal(registered().value.target, target);
  assert.equal(Object.hasOwn(registered().value, 'systems'), false);
  assert.deepEqual(f.documents.get('control-layouts-v1'), { revision: 3, value: editorLayout });
  assert.ok(f.writes.every(write => write.key !== 'control-layouts-v1'));
});

test('optional editor absence and restart preserve note access and re-register the actual hook row', async () => {
  const f = fixture();
  f.hookState.available = false;
  const module = await f.instance();
  assert.equal((await module.contributions(context())).length, 1);
  assert.equal((await module.contributions(settingsContext())).length, 1);
  const note = await module.dispatch('open', {}, context());
  await module.dispatch('save', submit(note, 'save', 'Sin editor'), context());
  const settings = await module.dispatch('open-settings', {}, settingsContext());
  const saved = await module.dispatch('save-settings', submitSettings(settings, { ...choices, systemButton: true }), settingsContext());
  assert.match(saved.text, /ajustes se han guardado.*Editor de controles/);
  assert.deepEqual(checkboxValues(saved), { ...choices, systemButton: true });
  assert.equal(f.hookState.rows.size, 0);
  f.hookState.available = true;
  await module.onEvent({ type: 'hooks-changed' });
  assert.equal(f.hookState.rows.get('system-notes').value.target, 'module:nelkano.notes:system-notes');
  const writes = f.hookState.writes.length;
  const registered = f.hookState.rows.get('system-notes');
  registered.value = Object.fromEntries(Object.entries(registered.value).reverse());
  registered.value.placement = Object.fromEntries(Object.entries(registered.value.placement).reverse());
  await module.onEvent({ type: 'hooks-changed' });
  assert.equal(f.hookState.writes.length, writes);
  f.hookState.rows.clear();
  // A coalesced provider restart may already report available again.
  await module.onEvent({ type: 'hooks-changed' });
  assert.equal(f.hookState.writes.length, writes + 1);
  assert.equal(field(await module.dispatch('open', {}, context())).initial, 'Sin editor');
  await module.deactivate();
  f.hookState.rows.clear();
  await module.onEvent({ type: 'hooks-changed' });
  assert.equal(f.hookState.rows.size, 0);
  await module.activate();
  assert.equal(f.hookState.rows.size, 1);
});

test('hook registration errors after a successful CAS report saved settings and recover without another write', async () => {
  const f = fixture(), module = await f.instance();
  const panel = await module.dispatch('open-settings', {}, settingsContext());
  f.hookState.fail = true;
  const selected = { ...choices, systemButton: true };
  const saved = await module.dispatch('save-settings', submitSettings(panel, selected), settingsContext());
  assert.match(saved.text, /ajustes se han guardado.*Falta actualizar/);
  assert.equal(action(saved, 'save-settings').payload.revision, 1);
  assert.deepEqual(checkboxValues(saved), selected);
  assert.deepEqual(f.documents.get('settings-v1').value, { schemaVersion: 1, ...selected });
  assert.equal(f.writes.length, 1);
  f.hookState.fail = false;
  const reopened = await module.dispatch('open-settings', {}, settingsContext());
  assert.doesNotMatch(reopened.text, /Falta actualizar/);
  assert.equal(Object.hasOwn(f.hookState.rows.get('system-notes').value, 'systems'), false);
  assert.equal(f.writes.length, 1);
});

test('a provider disappearing after status does not prevent Notes activation or alter note documents', async () => {
  const f = fixture();
  f.host.hooks.list = async () => { f.hookState.available = false; throw Error('provider-disappeared'); };
  const module = await f.instance();
  assert.equal((await module.contributions(context())).length, 1);
  const panel = await module.dispatch('open', {}, context());
  await module.dispatch('save', submit(panel, 'save', 'Sigue disponible'), context());
  assert.equal(field(await module.dispatch('open', {}, context())).initial, 'Sigue disponible');
  assert.equal(f.writes.length, 1);
  assert.ok(f.writes[0].key.startsWith('note-v1-'));
});
