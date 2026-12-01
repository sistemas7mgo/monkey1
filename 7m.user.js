// ==UserScript==
// @name         WispHub - Acceso automático a ONU
// @namespace    https://raw.githubusercontent.com/BraTeoMXpruebas/tampermonkey-scripts/main/
// @version      2.6.1
// @description  Acceso a ONU y pestaña Advanced: máximo dos intentos por equipo y pestaña; excluye Instalaciones
// @match        https://*.wisphub.app/*
// @match        https://*.wisphub.net/*
// @updateURL    https://raw.githubusercontent.com/BraTeoMXpruebas/tampermonkey-scripts/refs/heads/main/7m.user.js
// @downloadURL  https://raw.githubusercontent.com/BraTeoMXpruebas/tampermonkey-scripts/refs/heads/main/7m.user.js
// @exclude      /^https:\/\/(?:[^/]+\.)?wisphub\.(?:app|net)\/Instalaciones(?:[/?#].*)?$/i
// @include      /^http:\/\/10\.\d{1,3}\.\d{1,3}\.\d{1,3}:1025\/.*/
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    function esInstalaciones() {
        return /(^|\.)wisphub\.(app|net)$/i.test(location.hostname) &&
            /^\/Instalaciones(?:\/|$)/i.test(location.pathname);
    }

    if (esInstalaciones()) return;

    const PUERTO = '1025';
    const MAXIMO_INTENTOS = 2;
    const CLAVE_INTENTOS = `7m-onu-intentos-${location.hostname}:${PUERTO}`;
    const CONTRASENA = '7mtelecom';

    /*
     * Segmentos autorizados:
     *
     * 10.x.x.0/25 (segundo y tercer octeto de 0 a 255).
     *
     * Direcciones utilizables:
     * .1 hasta .126
     */

    function esIpPermitida(ip) {
        if (!/^\d{1,3}(?:\.\d{1,3}){3}$/.test(ip)) return false;
        const partes = ip.split('.').map(Number);

        if (partes.length !== 4) return false;

        const [primero, segundo, tercero, cuarto] = partes;

        return (
            primero === 10 &&
            segundo >= 0 && segundo <= 255 &&
            tercero >= 0 && tercero <= 255 &&
            cuarto >= 1 &&
            cuarto <= 126
        );
    }

    /*
     * Abrir la IP seleccionada en el puerto 1025.
     */
    document.addEventListener('click', function (evento) {
        if (esInstalaciones()) return;
        const elemento = evento.target.closest('a, td, span');

        if (!elemento) return;

        const coincidencia = elemento.textContent.match(
            /\b(10\.(?:\d{1,3}\.){2}\d{1,3})\b/
        );

        if (!coincidencia) return;

        const ip = coincidencia[1];

        // No modificar IP que no pertenezca a los segmentos autorizados.
        if (!esIpPermitida(ip)) return;

        evento.preventDefault();
        evento.stopPropagation();
        evento.stopImmediatePropagation();

        window.open(
            `http://${ip}:${PUERTO}`,
            '_blank'
        );
    }, true);

    /*
     * Introducir la contraseña e iniciar sesión.
     */
    function ingresarAutomaticamente() {
        if (esInstalaciones()) return false;
        const esPaginaONU =
            location.protocol === 'http:' &&
            location.port === PUERTO &&
            esIpPermitida(location.hostname);

        if (!esPaginaONU) return false;

        const campo = document.querySelector(
            'input[type="password"]'
        );

        if (!campo || campo.dataset.ingresoAutomatico === 'si') {
            return false;
        }

        // Conservar el límite al recargar o regresar al formulario.
        // Si no se puede guardar el contador, no iniciar sesión automáticamente.
        try {
            const intentos = Number(sessionStorage.getItem(CLAVE_INTENTOS) || '0');
            if (!Number.isInteger(intentos) || intentos < 0 || intentos >= MAXIMO_INTENTOS) {
                return false;
            }
        } catch {
            return false;
        }

        campo.dataset.ingresoAutomatico = 'si';
        campo.focus();

        /*
         * Usar el modificador original del navegador para que
         * la interfaz de la ONU reconozca la contraseña.
         */
        const modificador = Object.getOwnPropertyDescriptor(
            HTMLInputElement.prototype,
            'value'
        );

        modificador.set.call(campo, CONTRASENA);

        campo.dispatchEvent(
            new Event('input', { bubbles: true })
        );

        campo.dispatchEvent(
            new Event('change', { bubbles: true })
        );

        /*
         * Presionar Log in después de 100 milisegundos.
         */
        setTimeout(function () {
            const botones = Array.from(
                document.querySelectorAll(
                    'button, input[type="submit"], input[type="button"]'
                )
            );

            const botonLogin = botones.find(function (boton) {
                const texto = (
                    boton.innerText ||
                    boton.value ||
                    ''
                ).trim().toLowerCase();

                return [
                    'log in',
                    'login',
                    'ingresar',
                    'iniciar sesión'
                ].includes(texto);
            });

            const puedeEnviarFormulario = campo.form &&
                typeof campo.form.requestSubmit === 'function';
            if (!botonLogin && !puedeEnviarFormulario) return;
            if (esInstalaciones()) return;

            // Registrar antes de enviar. No reiniciar automáticamente el contador.
            try {
                const intentos = Number(sessionStorage.getItem(CLAVE_INTENTOS) || '0');
                if (!Number.isInteger(intentos) || intentos < 0 || intentos >= MAXIMO_INTENTOS) return;
                sessionStorage.setItem(CLAVE_INTENTOS, String(intentos + 1));
            } catch {
                return;
            }

            if (botonLogin) {
                botonLogin.click();
                return;
            }

            if (
                campo.form &&
                typeof campo.form.requestSubmit === 'function'
            ) {
                campo.form.requestSubmit();
            }
        }, 100);

        return true;
    }

    // Abrir Advanced una sola vez al aparecer la interfaz del equipo.
    let advancedAbierto = false;
    function abrirAdvanced() {
        if (advancedAbierto || esInstalaciones() ||
            location.protocol !== 'http:' || location.port !== PUERTO ||
            !esIpPermitida(location.hostname)) return false;

        const campoClave = document.querySelector('input[type="password"]');
        if (campoClave && campoClave.getClientRects().length > 0) return false;

        const pestaña = Array.from(document.querySelectorAll(
            'a, button, [role="tab"], li'
        )).find(elemento =>
            /^(advanced|avanzado|avanzada)$/i.test(elemento.textContent.trim()) &&
            elemento.getClientRects().length > 0 &&
            !elemento.disabled
        );
        if (!pestaña) return false;

        advancedAbierto = true;
        pestaña.click();
        return true;
    }

    function revisarPagina() {
        ingresarAutomaticamente();
        if (abrirAdvanced()) observador.disconnect();
    }

    // Seguir observando después del ingreso para detectar Advanced,
    // incluso cuando el equipo cambia de pantalla sin recargar.
    const observador = new MutationObserver(revisarPagina);

    observador.observe(document, {
        childList: true,
        subtree: true
    });

    document.addEventListener(
        'DOMContentLoaded',
        revisarPagina
    );
    revisarPagina();
})();

