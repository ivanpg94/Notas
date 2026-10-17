# Notas

Módulo opcional de Nelkano para guardar una nota privada por juego. Compatible
con Android y escritorio JVM. Usa exclusivamente el SDK público y los
componentes gráficos de la aplicación; no requiere cuenta ni conexión a Internet.

## Uso

En **Ajustes → General → Biblioteca → Notas** puedes elegir tres accesos
independientes:

- **Botón de sistema**: aparece activo en el Editor de controles. Desde el editor
  puedes moverlo, cambiar su tamaño y activar o desactivar su visibilidad por
  perfil de sistema y orientación.
- **Portada del juego**: acceso desde la cabecera de la ficha del juego.
- **Ajustes del juego**: acceso desde la configuración durante una partida.

Por defecto está activa Portada del juego. Los tres accesos editan la misma nota
del juego, de hasta 4000 caracteres Unicode. Guardar persiste y cierra el
formulario; Cerrar descarta el borrador. Borrar solicita confirmación.
Los textos están disponibles en español e inglés.

El editor conserva las posiciones y la visibilidad. GB/GBC comparten un perfil,
igual que NDS/SNES. Desmarcar Botón de sistema retira el control sin modificar los
datos del editor. Si guardas un perfil mientras Notas no está registrada, el
editor puede retirar sus valores antiguos y usar los iniciales al volver a activarla.

Las notas y los ajustes sobreviven a reinicios y actualizaciones con el mismo
autor. Al desinstalar, **Eliminar también sus datos** permite borrarlos. Cada
juego tiene un documento distinto; eliminar un juego no elimina automáticamente
su nota. Ante un conflicto con otra instancia, el formulario conserva el borrador:
cópialo, cierra y vuelve a abrir para revisar la versión guardada.

## Permisos e identidad

- `storage.private.cas`: guardar notas y configuración privadas mediante revisiones.
- `modules.hooks`: registrar el botón con el gancho público opcional
  `nelkano.control-editor/system-buttons` 1.0.0.

El módulo no solicita acceso a red, ROMs, partidas, micrófono ni cuenta.
La integración con el editor es opcional; el resto de accesos funciona sin ella.

| Dato | Valor |
| --- | --- |
| Identificador | `nelkano.notes` |
| Nombre | Notas |
| Versión | `0.1.0` |
| SDK | `0.2.0` |
| Plataformas | `android`, `jvm-desktop` |
| Huella pública del autor | `10490da61e1c00de808432f6837ec25876b565d44d5c611f872e8524fda92c2b` |

## Paquete listo para distribuir

[Descargar Notas 0.1.0](releases/0.1.0/Notas.nelkmod).
El paquete está firmado y coincide con las fuentes compiladas por el SDK.
Su SHA-256 figura en [SHA256SUMS](releases/0.1.0/SHA256SUMS).

Este repositorio no contiene claves privadas. Conserva la clave existente fuera
de Git: perderla o cambiarla impide actualizar la identidad ya instalada.

Después de hacer el primer push, si el repositorio es público, la URL directa
para registrar la descarga en la web de Nelkano será:

```text
https://raw.githubusercontent.com/ivanpg94/Notas/main/releases/0.1.0/Notas.nelkmod
```

No sustituyas el archivo de una versión ya publicada. Para una actualización,
aumenta la versión del manifiesto y crea una carpeta nueva dentro de `releases/`,
con su paquete, checksum y excepción correspondiente en `.gitignore`.

## Desarrollo

Las fuentes están en `src/`, el manifiesto declara los recursos que se empaquetan
y el icono se conserva en `assets/`. No hay dependencias npm del módulo.
Con Node.js instalado, las pruebas unitarias se ejecutan sin instalar paquetes:

```powershell
npm test
```

Para validar, compilar o firmar, utiliza el CLI `nelkmod` de las herramientas
oficiales del SDK de Nelkano, instalado por separado:

```powershell
nelkmod check .
nelkmod build .
nelkmod verify releases/0.1.0/Notas.nelkmod 10490da61e1c00de808432f6837ec25876b565d44d5c611f872e8524fda92c2b
```

También puedes invocar `node RUTA_DEL_SDK/tooling/cli.mjs` en lugar de `nelkmod`.
`build` regenera `dist/`; se puede eliminar sin perder fuentes ni recursos.
Para empaquetar cambios, proporciona la ruta de tu clave privada existente y una
salida nueva dentro de `outputs/`:

```powershell
New-Item -ItemType Directory -Force -Path outputs | Out-Null
nelkmod pack . RUTA_PRIVADA/notes.pem outputs/Notas.nelkmod
nelkmod verify outputs/Notas.nelkmod 10490da61e1c00de808432f6837ec25876b565d44d5c611f872e8524fda92c2b
```

El generador opcional `python tools/render-icon.py` requiere Pillow solamente
para regenerar el icono. La aplicación y el módulo no ejecutan Python.

Las pruebas unitarias usan puertos simulados y no certifican la interfaz ni el
almacenamiento físico de Android o escritorio. Las pruebas de integración con
el Editor de controles y el worker nativo se conservan en el repositorio de
Nelkano, pues necesitan esos componentes externos. La revisión manual de esta
entrega en Redmi corresponde a Ivan.

## Primer push

El remoto `origin` apunta a `https://github.com/ivanpg94/Notas.git` y la rama es
`main`. Desde esta carpeta:

```powershell
git push -u origin main
```
