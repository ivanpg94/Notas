export const moduleId = 'nelkano.notes';
export const maxNoteCharacters = 4000;
const settingsKey = 'settings-v1';
const settingsFields = ['systemButton', 'gameCover', 'gameSettings'];
const defaultSettings = { systemButton: false, gameCover: true, gameSettings: false };
const editorId = 'nelkano.control-editor';
const systemButtonId = 'system-notes';
const systemButtonTarget = 'module:' + moduleId + ':' + systemButtonId;
const systemButtonPlacement = {
  portrait: { x: 0.945, y: 0.34, scale: 1, visible: true },
  landscape: { x: 0.965, y: 0.34, scale: 1, visible: true },
};

const messages = {
  es: {
    title: 'Notas', field: 'Nota de este juego', save: 'Guardar', remove: 'Borrar', close: 'Cerrar',
    hint: 'Hasta 4000 caracteres. La nota se guarda en este dispositivo.',
    conflict: 'La nota cambió mientras la editabas. Tu borrador sigue aquí. Cópialo, cierra y vuelve a abrir Notas para revisar la versión guardada.',
    context: 'Abre Notas desde la ficha de un juego o durante su partida.',
    stale: 'Esta acción pertenece a otro juego. Cierra Notas y vuelve a abrirlo desde su ficha.',
    inactive: 'Activa el módulo Notas antes de usarlo.',
    missing: 'Notas necesita el permiso de almacenamiento privado del módulo.',
    empty: 'Escribe una nota antes de guardar. Para eliminar la nota guardada, usa Borrar.',
    limit: 'La nota admite un máximo de 4000 caracteres. Acorta el texto antes de guardar.',
    revision: 'Este formulario ya no es válido. Copia el borrador, cierra y vuelve a abrir Notas.',
    confirmation: 'Confirma el borrado de la nota para continuar.',
    corrupt: 'No se pueden leer los datos de esta nota. No se ha modificado la nota guardada.',
    storage: 'No se pudo acceder a la nota. Conserva el texto y vuelve a intentarlo.',
    action: 'Esta acción de Notas no está disponible.',
    settingsHint: 'Elige dónde mostrar Notas. Puedes activar varias opciones o ninguna.',
    settingsDescription: 'Elegir dónde aparece Notas',
    systemButton: 'Botón de sistema', gameCover: 'Portada del juego', gameSettings: 'Ajustes del juego',
    settingsContext: 'Abre esta configuración desde Ajustes → Notas.',
    settingsValues: 'Selecciona las opciones mediante las casillas antes de guardar.',
    settingsConflict: 'Los ajustes cambiaron mientras los editabas. Tu selección sigue aquí. Anótala, cierra y vuelve a abrir Ajustes → Notas para revisar la configuración guardada.',
    settingsCorrupt: 'No se pueden leer los ajustes de Notas. La configuración guardada no se ha modificado.',
    settingsStorage: 'No se pudo acceder a los ajustes de Notas. Conserva tu selección y vuelve a intentarlo.',
    editorUnavailable: 'El Editor de controles no está disponible. El botón se registrará cuando vuelva a estar activo.',
    editorRetry: 'Falta actualizar el botón en el Editor de controles. Cierra y vuelve a abrir estos ajustes para reintentarlo.',
    savedEditorUnavailable: 'Los ajustes se han guardado. El botón se registrará cuando el Editor de controles vuelva a estar activo.',
    savedEditorRetry: 'Los ajustes se han guardado. Falta actualizar el botón en el Editor de controles. Cierra y vuelve a abrir estos ajustes para reintentarlo.',
  },
  en: {
    title: 'Notes', field: 'Note for this game', save: 'Save', remove: 'Delete', close: 'Close',
    hint: 'Up to 4000 characters. The note is stored on this device.',
    conflict: 'The note changed while you were editing it. Your draft is still here. Copy it, close and reopen Notes to review the saved version.',
    context: 'Open Notes from a game details screen or during gameplay.',
    stale: 'This action belongs to another game. Close Notes and reopen it from the game details screen.',
    inactive: 'Enable the Notes module before using it.',
    missing: 'Notes needs permission to use its private module storage.',
    empty: 'Write a note before saving. To remove the saved note, use Delete.',
    limit: 'A note can contain up to 4000 characters. Shorten the text before saving.',
    revision: 'This form is no longer valid. Copy your draft, close and reopen Notes.',
    confirmation: 'Confirm deletion of the note to continue.',
    corrupt: 'The note data could not be read. The saved note has not been changed.',
    storage: 'The note could not be accessed. Keep your text and try again.',
    action: 'This Notes action is not available.',
    settingsHint: 'Choose where to show Notes. You can enable several options or none.',
    settingsDescription: 'Choose where Notes appears',
    systemButton: 'System button', gameCover: 'Game cover', gameSettings: 'Game settings',
    settingsContext: 'Open this configuration from Settings → Notes.',
    settingsValues: 'Use the checkboxes to choose your options before saving.',
    settingsConflict: 'The settings changed while you were editing them. Your choices are still here. Make a note of them, close and reopen Settings → Notes to review the saved configuration.',
    settingsCorrupt: 'The Notes settings could not be read. The saved configuration has not been changed.',
    settingsStorage: 'The Notes settings could not be accessed. Keep your choices and try again.',
    editorUnavailable: 'The control editor is unavailable. The button will be registered when it is active again.',
    editorRetry: 'The control editor button still needs updating. Close and reopen these settings to try again.',
    savedEditorUnavailable: 'Your settings have been saved. The button will be registered when the control editor is active again.',
    savedEditorRetry: 'Your settings have been saved. The control editor button still needs updating. Close and reopen these settings to try again.',
  },
};

class NotesError extends Error {
  constructor(code) { super(code); this.code = code; }
}
const fail = code => { throw new NotesError(code); };
const language = context => String(context?.language ?? '').toLowerCase().startsWith('en') ? messages.en : messages.es;
const signature = value => Array.isArray(value) ? '[' + value.map(signature).join(',') + ']' :
  value && typeof value === 'object' ? '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + signature(value[key])).join(',') + '}' : JSON.stringify(value);

// Escape every underscore too, so an escaped ID can never collide with a literal ID.
// Current content hashes pass through unchanged; opaque IDs never become paths.
function noteKey(gameId) {
  if (typeof gameId !== 'string' || !gameId || gameId.length > 128) fail('context');
  const encoded = gameId.replace(/[^a-zA-Z0-9-]/gu, character => '_' + character.codePointAt(0).toString(16) + '_');
  const key = 'note-v1-' + encoded;
  if (key.length > 128) fail('context');
  return key;
}

function gameContext(context, payload) {
  if (context?.surface !== 'game' && context?.surface !== 'emulation') fail('context');
  if (context.surface === 'emulation' && (!context.session || typeof context.session.id !== 'string' ||
      !context.session.id || !Number.isSafeInteger(context.session.generation) || context.session.generation < 0)) fail('context');
  const key = noteKey(context.gameId);
  if (payload.gameId !== undefined && payload.gameId !== context.gameId) fail('stale');
  return { gameId: context.gameId, key };
}

function settingsContext(context, payload) {
  if (context?.surface !== 'settings' || payload.gameId !== undefined || payload.note !== undefined) fail('settingsContext');
}

function validSettings(value, error = 'settingsValues') {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      settingsFields.some(id => typeof value[id] !== 'boolean')) fail(error);
  return { systemButton: value.systemButton, gameCover: value.gameCover, gameSettings: value.gameSettings };
}

function revisionOf(payload) {
  if (!Number.isSafeInteger(payload.revision) || payload.revision < 0) fail('revision');
  return payload.revision;
}

function validNote(value) {
  if (typeof value !== 'string' || !value.trim()) fail('empty');
  if (Array.from(value).length > maxNoteCharacters) fail('limit');
  return value;
}

/** Uses only public SDK 0.2.0 contributions, panels and private CAS documents. */
export function createModule(host) {
  if (typeof host?.storage?.read !== 'function' || typeof host.storage.compareAndSwap !== 'function') {
    throw new Error(messages.es.missing);
  }
  let active = false;
  let buttonRegistration = 'unavailable';

  async function readSettings() {
    const record = await host.storage.read(settingsKey);
    if (!record || !Number.isSafeInteger(record.revision) || record.revision < 0) fail('settingsCorrupt');
    if (record.value === null) return { revision: record.revision, settings: { ...defaultSettings } };
    if (record.value?.schemaVersion !== 1) fail('settingsCorrupt');
    return { revision: record.revision, settings: validSettings(record.value, 'settingsCorrupt') };
  }

  async function publishSystemButton(settings) {
    try {
      if (typeof host.hooks?.status !== 'function' || typeof host.hooks.list !== 'function' ||
          typeof host.hooks.contribute !== 'function') return buttonRegistration = 'unavailable';
      const status = await host.hooks.status();
      if (!status.some(item => item.provider === editorId && item.hook === 'system-buttons' && item.available)) {
        return buttonRegistration = 'unavailable';
      }
      const value = {
        label: 'Notas', icon: 'assets/notes.png', target: systemButtonTarget, actionId: 'open',
        placement: systemButtonPlacement, ...(!settings.systemButton ? { systems: [] } : {}),
      };
      const rows = await host.hooks.list(editorId, 'system-buttons');
      const existing = rows.find(item => item.moduleId === moduleId && item.id === systemButtonId);
      // Inspect the actual registry so a provider restart cannot leave a stale local cache.
      // Comparing canonical values also makes our own hooks-changed event a no-op.
      if (!existing || signature(existing.value) !== signature(value)) {
        await host.hooks.contribute(editorId, 'system-buttons', systemButtonId, value);
      }
      return buttonRegistration = 'ready';
    } catch {
      // An optional provider may disappear between status, list and contribute.
      return buttonRegistration = 'failed';
    }
  }

  function registrationNotice(settings, text, saved = false) {
    if (buttonRegistration === 'failed') return saved ? text.savedEditorRetry : text.editorRetry;
    if (settings.systemButton && buttonRegistration === 'unavailable') return saved ? text.savedEditorUnavailable : text.editorUnavailable;
    return '';
  }

  function settingsPanel(record, text, conflict = false, notice = '') {
    return {
      kind: 'panel', layout: 'form', dismissAction: 'close-settings', id: 'notes-settings', title: text.title,
      text: conflict ? text.settingsConflict : notice || text.settingsHint,
      fields: settingsFields.map(id => ({ id, kind: 'checkbox', label: text[id], initial: record.settings[id] })),
      rows: [],
      actions: [
        { actionId: 'save-settings', label: text.save, payload: { revision: record.revision }, primary: true, placement: 'footer', enabled: !conflict },
        { actionId: 'close-settings', label: text.close, submitFields: false },
      ],
    };
  }

  async function readNote(gameId, key) {
    const record = await host.storage.read(key);
    if (!record || !Number.isSafeInteger(record.revision) || record.revision < 0) fail('corrupt');
    const value = record.value;
    if (value === null) return { revision: record.revision, note: '', exists: false };
    if (!value || typeof value !== 'object' || Array.isArray(value) || value.schemaVersion !== 1 ||
        value.gameId !== gameId || typeof value.note !== 'string' || !value.note.trim() ||
        Array.from(value.note).length > maxNoteCharacters) fail('corrupt');
    return { revision: record.revision, note: value.note, exists: true };
  }

  function panel(gameId, record, text, { draft = record.note, conflict = false } = {}) {
    const payload = { gameId, revision: record.revision };
    return {
      kind: 'panel', layout: 'form', dismissAction: 'close', id: 'notes-editor', title: text.title,
      text: conflict ? text.conflict : text.hint,
      fields: [{ id: 'note', kind: 'text', label: text.field, initial: draft, multiline: true }],
      rows: [],
      actions: [
        { actionId: 'save', label: text.save, payload, primary: true, placement: 'footer', enabled: !conflict },
        ...(record.exists ? [{ actionId: 'delete', label: text.remove, payload, confirm: true, enabled: !conflict }] : []),
        { actionId: 'close', label: text.close, submitFields: false },
      ],
    };
  }

  async function conflictPanel(gameId, key, revision, draft, text) {
    const latest = await readNote(gameId, key);
    // Keep the original revision: a second click cannot silently overwrite the other edit.
    // A stable form ID also keeps the app's text draft intact while displaying the conflict.
    return panel(gameId, { ...latest, revision }, text, { draft, conflict: true });
  }

  return {
    async activate() {
      active = true;
      try { await publishSystemButton((await readSettings()).settings); } catch { buttonRegistration = 'failed'; }
    },
    async deactivate() { active = false; buttonRegistration = 'unavailable'; },
    async onEvent(event) {
      if (active && event?.type === 'hooks-changed') {
        try { await publishSystemButton((await readSettings()).settings); } catch { buttonRegistration = 'failed'; }
      }
      return null;
    },
    async contributions(context) {
      if (!active) return [];
      const text = language(context);
      if (context?.surface === 'settings') return [{
        moduleId, id: 'notes-settings', slot: 'SETTINGS_SECTION', label: text.title,
        actionId: 'open-settings', category: 'general', section: 'Biblioteca', description: text.settingsDescription,
        icon: 'assets/notes.png',
      }];
      try {
        gameContext(context, {});
        const { settings } = await readSettings();
        const contribution = (id, slot) => ({
          moduleId, id, slot, label: text.title, actionId: 'open',
          icon: 'assets/notes.png',
          visibility: { requiresGame: true, ...(context.surface === 'emulation' ? { requiresSession: true } : {}) },
          payload: { gameId: context.gameId },
          ...(slot === 'PLAYER_SYSTEM_BUTTON' ? { placement: systemButtonPlacement } : {}),
        });
        if (context.surface === 'game') return settings.gameCover ? [contribution('game-notes', 'GAME_HEADER_ACTION')] : [];
        return [
          ...(settings.systemButton ? [contribution(systemButtonId, 'PLAYER_SYSTEM_BUTTON')] : []),
          ...(settings.gameSettings ? [contribution('game-settings-notes', 'PLAYER_MENU')] : []),
        ];
      } catch { return []; }
    },
    async dispatch(action, payload = {}, context = {}) {
      // Closing never writes, even if the module was disabled while the panel was open.
      if (action === 'close' || action === 'close-settings') return { kind: 'close-panel' };
      const text = language(context);
      const settingsAction = action === 'open-settings' || action === 'save-settings';
      try {
        if (!active) fail('inactive');
        if (!payload || typeof payload !== 'object' || Array.isArray(payload)) fail('context');
        if (settingsAction) {
          settingsContext(context, payload);
          if (action === 'open-settings') {
            const record = await readSettings();
            await publishSystemButton(record.settings);
            return settingsPanel(record, text, false, registrationNotice(record.settings, text));
          }
          const revision = revisionOf(payload);
          const settings = validSettings(payload);
          if (!await host.storage.compareAndSwap(settingsKey, revision, { schemaVersion: 1, ...settings })) {
            return settingsPanel({ revision, settings }, text, true);
          }
          await publishSystemButton(settings);
          const notice = registrationNotice(settings, text, true);
          if (notice) return settingsPanel({ revision: revision + 1, settings }, text, false, notice);
          return { kind: 'close-panel' };
        }
        const { gameId, key } = gameContext(context, payload);
        if (action === 'open') return panel(gameId, await readNote(gameId, key), text);
        if (action !== 'save' && action !== 'delete') fail('action');
        const revision = revisionOf(payload);
        if (action === 'save') {
          const note = validNote(payload.note);
          const value = { schemaVersion: 1, gameId, note };
          if (!await host.storage.compareAndSwap(key, revision, value)) {
            return await conflictPanel(gameId, key, revision, note, text);
          }
        } else {
          if (payload.confirmed !== true) fail('confirmation');
          const saved = await readNote(gameId, key);
          const draft = typeof payload.note === 'string' ? payload.note : saved.note;
          if (saved.revision !== revision) return await conflictPanel(gameId, key, revision, draft, text);
          if (!saved.exists) return { kind: 'close-panel' };
          // A null document is a tombstone with its revision retained by the public CAS port.
          if (!await host.storage.compareAndSwap(key, revision, null)) {
            return await conflictPanel(gameId, key, revision, draft, text);
          }
        }
        return { kind: 'close-panel' };
      } catch (error) {
        throw new Error(text[error instanceof NotesError ? error.code : settingsAction ? 'settingsStorage' : 'storage']);
      }
    },
  };
}
