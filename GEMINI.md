# Reglas Obligatorias del Repositorio — PFM 4: Certificación Académica Digital en Blockchain

Este documento define las normas obligatorias de arquitectura, desarrollo, seguridad y verificación para el Proyecto Final de Máster (**PFM 4 / TFM 4: Certificación Académica Digital en Blockchain** sobre Ethereum / redes EVM).

---

## 1. Stack Tecnológico de Smart Contracts

- **Lenguaje:** Solidity `^0.8.24` (fijado de forma consistente en `sc/foundry.toml` y en los pragmas de todos los archivos `.sol`).
- **Framework de desarrollo y testing:** Foundry (`forge`, `cast`, `anvil`) ubicado en el directorio `/sc`.
- **Entorno objetivo:** WSL Ubuntu con despliegue compatible con red local **Anvil** y testnets EVM (**Ethereum Sepolia** y **Polygon Amoy**).
- **Licencia:** Todas las fuentes Solidity deben incluir el identificador `// SPDX-License-Identifier: MIT`, alineado con el archivo `LICENSE` en la raíz del repositorio.

---

## 2. Documentación y Estándares de Código

- **NatSpec obligatorio:** Toda función `public` y `external` (además de contratos, interfaces, structs, enums y eventos relevantes) debe documentarse con etiquetas NatSpec completas:
  - `@notice` (descripción funcional clara),
  - `@param` (para cada parámetro),
  - `@return` (para cada valor de retorno),
  - y `@dev` cuando aplique aclarar invariantes técnicos o consideraciones de seguridad.
- **Comentarios claros:** Explicar invariantes, controles de acceso, transiciones de estado y decisiones de diseño con comentarios concisos y precisos.
- **Formato y estilo:** Mantener un formato limpio compatible con `forge fmt`, nombres descriptivos y organización coherente dentro de cada contrato (tipos/enums/structs, estado, eventos, errores, modificadores, constructor, funciones externas/públicas, funciones de consulta e internas).

---

## 3. Seguridad e Higiene de Git

- **Cero secretos en el repositorio:** Nunca incluir claves privadas, mnemónicos, API keys ni archivos `.env` con valores reales en git. Utilizar únicamente plantillas seguras (por ejemplo `.env.example`) y lectura vía `vm.envUint` / variables de entorno en scripts.
- **Archivos excluidos:** Mantener configurado `.gitignore` en la raíz para excluir `.env`, `.env.*`, claves (`*.pem`, `*.key`), `node_modules/`, artefactos de compilación/caché/broadcast de Foundry (`sc/out/`, `sc/cache/`, `sc/broadcast/`) y archivos temporales del sistema.
- **Licencia del repositorio:** Conservar el archivo `LICENSE` bajo licencia **MIT** en la raíz.
- **Controles de seguridad on-chain:**
  - Validar siempre direcciones distintas de `address(0)` y hashes distintos de `bytes32(0)`.
  - Aplicar controles de acceso estrictos (administrador para gobernanza de emisores; solo emisores `Active` y verificados para emitir y revocar sus propios certificados).
  - Prevenir emisión duplicada por hash SHA-256 y doble revocación.

---

## 4. Flujo Obligatorio de Compilación y Testing

- **Verificación tras cada cambio:** Después de crear o modificar cualquier archivo `.sol` (contratos, scripts o tests), es obligatorio ejecutar desde `/sc`:
  ```bash
  forge build
  forge test
  ```
- **Reporte fiel:** Reportar siempre el resultado real de la compilación y de las pruebas ejecutadas (incluyendo advertencias, fallos o cobertura de casos si corresponde), sin asumir ni omitir verificaciones.

---

## 5. Arquitectura Limpia y Modular (TFM 4)

La estructura del repositorio debe mantenerse separada por responsabilidades:

- `/sc`: Contratos inteligentes, scripts de despliegue y suite de pruebas con Foundry (`src/`, `script/`, `test/`).
- `/web`: Aplicación frontend Web3 para emisión y verificación de credenciales.
- `/mcp-server`: Integración de herramientas / servidor MCP del proyecto.
- `/docs`, `/ai-logs`, `/screenshots`: Documentación académica, trazabilidad y evidencias del TFM.

### Principios de Dominio de Certificación Académica

- **Privacidad y anclaje criptográfico:** Los certificados académicos se registran on-chain mediante el **hash SHA-256 (`bytes32`)** del JSON/credencial y una referencia `metadataURI`, evitando exponer datos personales sensibles directamente en la blockchain.
- **Gobernanza de emisores:** Un `admin` gestiona el ciclo de vida y la verificación de instituciones emisoras (`Active`, `Suspended`, `Revoked`).
- **Ciclo de vida verificable:** Emisión individual y por lotes (`batch`), verificación pública por `certificateHash` o por `certificateId`, control automático de **expiración** (`expiryDate`, con `0` para certificados sin vencimiento) y **revocación con motivo** auditable (`Revocation`).
