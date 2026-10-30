# Compartir una revisión temporal

1. Ejecuta `npm.cmd run review` en la carpeta del proyecto. Compila una vista separada en `dist-review` y abre un servidor en `http://127.0.0.1:4173`.
2. Abre `tmp/review-access.txt`: contiene el usuario y la contraseña de esta sesión. La contraseña se genera al iniciar y no se escribe en el código ni se sube a Git.
3. Instala ngrok desde https://ngrok.com/download/windows y vincula tu cuenta siguiendo el comando de https://dashboard.ngrok.com/get-started/your-authtoken. Ejecuta ese comando en tu propia terminal; el token no se comparte con quien revisa la web.
4. En otra terminal, ejecuta `ngrok http 4173`.
5. Copia la dirección **HTTPS** que aparece en `Forwarding`. Comparte con tu jefa esa dirección y el usuario/contraseña de revisión. No compartas el token de ngrok ni las claves de Gemini o Supabase.

Mantén ambas terminales abiertas y el equipo encendido, sin suspensión y con internet. Para detener la revisión, pulsa Ctrl+C en la terminal de ngrok y en la de la vista.

La protección de esta revisión es independiente del login de la aplicación. Las nuevas compilaciones requieren además una cuenta habilitada en Supabase según [Usuarios y permisos](access-control.md). El servidor sirve únicamente los archivos compilados y el gateway de Gemini; no comparte el código fuente ni los archivos `.env`.

Editar el código no actualiza una revisión que ya está corriendo. Para compartir los cambios de login, primero activa las migraciones y la cuenta administrativa; después detén el servidor de revisión y ejecuta de nuevo `npm.cmd run review`. Esto recompila `dist-review` y genera una nueva contraseña de revisión. El proceso de ngrok puede seguir abierto si se mantiene el puerto 4173.

Gemini utiliza la clave privada del equipo. Los borradores y archivos locales pertenecen al navegador de quien abre la web: tu jefa no recibe automáticamente tus borradores. Los servicios compartidos de Supabase y correo conservan sus requisitos de despliegue y sesión; la vista temporal no los da por configurados.
