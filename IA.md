# Bitácora de Uso de Inteligencia Artificial — PFM 4

**Proyecto:** Certificación Académica Digital en Blockchain (Ethereum / EVM)  
**Autor:** Juan Rochat  
**Entorno de desarrollo:** WSL Ubuntu, Foundry (`forge`, `cast`, `anvil`), Node.js/TypeScript, Antigravity IDE

---

## 1. Herramientas de IA Utilizadas

| Herramienta | Modalidad de uso | Propósito principal en el TFM |
| :--- | :--- | :--- |
| **Gemini (Chat)** | Asistente conversacional | Definición inicial de alcance funcional del PFM 4, contraste de requisitos académicos, resolución de dudas de Git/GitHub y revisión conceptual. |
| **Antigravity IDE (Agentes IA)** | Agente autónomo con acceso al workspace y terminal | Generación estructurada del contrato `AcademicCertification.sol`, scripts de despliegue, suite de pruebas Foundry, servidor MCP en TypeScript, diagramas Mermaid y verificación real mediante ejecución de comandos. |

---

## 2. Modelos Empleados por Fase

| Fase del Proyecto | Entregables principales | Modelo de IA empleado | Justificación de selección |
| :--- | :--- | :--- | :--- |
| **Fase 1: Reglas y Smart Contracts (`/sc`)** | `GEMINI.md`, `.gitignore`, `LICENSE`, `AcademicCertification.sol`, `Deploy.s.sol`, `AcademicCertification.t.sol` | **Gemini 4 Neon High** | Máxima precisión en diseño de arquitectura Solidity `^0.8.24`, controles de acceso, invariantes de seguridad, NatSpec completo y cobertura exhaustiva de casos edge y fuzzing. |
| **Fase 2: Tooling MCP y Documentación Técnica (`/mcp-server`, `/docs`, `/IA.md`)** | Servidor MCP de Foundry (`src/index.ts`, `README.md`), `docs/diagramas.md`, `IA.md` | **Gemini 4 Carbon Medium** *(apoyado por **Gemini 4 Neon High** en arquitectura MCP y validación)* | Balance óptimo entre velocidad y rigor técnico para integración TypeScript/SDK MCP, validación de esquemas `zod` y modelado de diagramas Mermaid. |
| **Fase 3: Frontend Web3 e Integración (`/web`)** *(planificada / en curso)* | Interfaz Next.js + Wallet Web3 para emisión, verificación SHA-256 y revocación | **Gemini 4 Carbon Medium** *(y **Gemini 4 Neon High** para integración crítica de firmas/ABI)* | Iteración ágil de componentes UI y flujos de usuario con verificación de contratos ABI reales. |

---

## 3. Estimación de Tiempo: Smart Contracts vs. Tooling / Frontend

| Bloque de Trabajo | Tiempo estimado con IA | Tiempo estimado sin IA (referencia) | Estado actual |
| :--- | :---: | :---: | :--- |
| **1. Smart Contracts, Despliegue y Testing (`/sc`)** | ~3.5 horas | ~16 – 20 horas | Completado (32/32 tests en verde + simulación de despliegue) |
| **2. Tooling MCP, Configuración Repo y Documentación (`/mcp-server`, `/docs`, `/IA.md`)** | ~2.0 horas | ~8 – 10 horas | Completado (servidor MCP compilado y diagramas técnicos) |
| **3. Frontend Web3 y Pruebas End-to-End (`/web`, `/screenshots`)** | ~5.0 – 6.0 horas *(estimado)* | ~20 – 25 horas | Pendiente / Próxima fase |
| **Total estimado del proyecto** | **~10.5 – 11.5 horas** | **~44 – 55 horas** | — |

---

## 4. Observaciones Técnicas, Decisiones y Errores Encontrados

### 4.1 Optimización de modificadores en Solidity (`unwrapped-modifier-logic`)
- **Observación:** Al compilar `AcademicCertification.sol` con Foundry `1.5.1-stable` (`Solc 0.8.24`), el linter integrado emitió dos notas `unwrapped-modifier-logic` sobre los modificadores `onlyAdmin` y `onlyAuthorizedIssuer`.
- **Solución aplicada:** Se encapsuló la lógica de verificación en funciones internas `view` (`_onlyAdmin()` y `_onlyAuthorizedIssuer()`), reduciendo la duplicación de bytecode en cada función decorada y obteniendo una compilación limpia sin advertencias ni notas.

### 4.2 Precompilado `sha256` en constantes de test e interacción con `vm.prank`
- **Error encontrado:** En la primera ejecución de `forge test`, 17 pruebas fallaron inesperadamente con `NotAuthorizedIssuer(address(this))` o error de profundidad en `vm.expectRevert`.
- **Causa raíz:** Las variables `constant` inicializadas con `sha256(...)` en Solidity ejecutan en tiempo de ejecución una llamada `STATICCALL` al precompilado `0x02`, consumiendo prematuramente los cheatcodes de un solo uso (`vm.prank` y `vm.expectRevert`) antes de invocar al contrato bajo prueba.
- **Solución aplicada:** Se movió el cálculo de los hashes de prueba (`hash1`, `hash2`, `hash3`, `hashUnknown`) a `setUp()` como variables de estado del contrato de test, logrando **32/32 pruebas aprobadas** (incluyendo 256 ejecuciones de fuzzing).

### 4.3 Prevención de falsos positivos por valores por defecto (`0`) en `enum`
- **Decisión de diseño:** En Solidity, un `struct` inexistente en un `mapping` devuelve ceros, lo que haría que `CertificateStatus(0)` se interpretase como `Valid` e `IssuerStatus(0)` como `Active`.
- **Solución aplicada:** Los getters estrictos (`getCertificate`, `getCertificateByHash`, `getIssuer`, `getRevocation`) revierten explícitamente con errores personalizados cuando la entidad no existe, mientras que `verifyCertificate` y `verifyCertificateById` devuelven `isValid = false` de forma controlada.

### 4.4 Autenticación en GitHub desde WSL Ubuntu mediante PAT
- **Error encontrado:** Al realizar el primer `git push` del repositorio desde WSL Ubuntu, GitHub rechazó la autenticación HTTPS con contraseña tradicional.
- **Solución aplicada:** Se configuró un **Personal Access Token (PAT)** con permisos de repositorio para autenticar el envío de forma segura, manteniendo estricto cumplimiento de `GEMINI.md` (cero credenciales o archivos `.env` versionados en git).

### 4.5 Seguridad y portabilidad del Servidor MCP de Foundry
- **Decisión de diseño:** En `/mcp-server/src/index.ts` se empleó `child_process.execFile` (sin invocar shell) junto con validación estricta con `zod` para evitar inyección de comandos, además de incorporar automáticamente `~/.foundry/bin` al `PATH` para garantizar la localización de `forge` y `cast` cuando el servidor es lanzado desde clientes MCP gráficos o IDEs.

---

## 5. Registro de Logs y Conversaciones (`/ai-logs`)

Los registros exportados de prompts, sesiones y trazas de agentes se almacenarán en el directorio [`/ai-logs`](./ai-logs) siguiendo la convención:

```text
YYYY-MM-DD_fase-XX_descripcion-corta.md
```

### Índice de sesiones registradas

| Fecha | Archivo en `/ai-logs` | Fase | Herramienta / Modelo | Resumen de la sesión |
| :--- | :--- | :--- | :--- | :--- |
| 2026-12-06 | *(pendiente de exportar)* `2026-12-06_fase-01_smart-contracts-foundry.md` | Fase 1 — Smart Contracts | Antigravity IDE / Gemini 4 Neon High | Creación de `GEMINI.md`, `.gitignore`, `LICENSE`, `AcademicCertification.sol`, `Deploy.s.sol` y 32 tests en Foundry. |
| 2026-12-06 | *(pendiente de exportar)* `2026-12-06_fase-02_mcp-diagramas-bitacora.md` | Fase 2 — Tooling y Docs | Antigravity IDE / Gemini 4 Carbon Medium & Neon High | Implementación de `/mcp-server`, diagramas Mermaid en `/docs/diagramas.md` y creación de `/IA.md`. |
| — | *(reservado para Fase 3)* | Fase 3 — Frontend Web3 | Antigravity IDE / Gemini 4 Carbon Medium | Desarrollo del frontend Next.js, conexión wallet y capturas en `/screenshots`. |
