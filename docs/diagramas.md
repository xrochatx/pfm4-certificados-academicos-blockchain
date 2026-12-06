# Diagramas Técnicos — PFM 4: Certificación Académica Digital en Blockchain

Este documento recoge la arquitectura general, los flujos secuenciales del ciclo de vida de credenciales y el modelo de entidades/clases del contrato inteligente `AcademicCertification.sol`.

---

## 1. Arquitectura General del Sistema

```mermaid
flowchart TB
    subgraph Users["Actores del Sistema"]
        Admin["Administrador de Gobernanza"]
        Issuer["Institución Emisora Verificada"]
        Student["Estudiante / Titular"]
        Verifier["Empleador / Verificador Externo"]
    end

    subgraph WebLayer["Capa Frontend Web3 (/web)"]
        NextApp["Aplicación Next.js + TypeScript"]
        HashEngine["Cálculo SHA-256 Local del JSON"]
        Wallet["Wallet / Proveedor Web3 (MetaMask / EIP-1193)"]
        NextApp --> HashEngine
        NextApp --> Wallet
    end

    subgraph OffChain["Almacenamiento Off-Chain"]
        CredJSON["Credencial Académica JSON (Datos Privados)"]
        IPFS["IPFS / Repositorio de Metadatos (metadataURI)"]
        CredJSON --> IPFS
    end

    subgraph EVM["Red Blockchain EVM (Anvil / Ethereum Sepolia / Polygon Amoy)"]
        SC["Smart Contract AcademicCertification.sol"]
        Storage["Estado On-Chain (certificates, issuers, revocations, usedHashes)"]
        Events["Eventos Auditables (Issuer*, CertificateIssued, CertificateRevoked, CertificateVerified)"]
        SC --> Storage
        SC --> Events
    end

    subgraph MCPTooling["Ecosistema Foundry y Servidor MCP (/mcp-server y /sc)"]
        IDE["Cliente MCP / Antigravity IDE"]
        MCP["Servidor MCP Foundry (Node.js + TypeScript / stdio)"]
        FoundryCLI["Foundry CLI (forge, cast, anvil)"]
        SCProject["Proyecto Contratos y Tests (/sc)"]
        IDE <-->|"JSON-RPC sobre stdio"| MCP
        MCP --> FoundryCLI
        FoundryCLI --> SCProject
    end

    subgraph Docs["Documentación y Trazabilidad TFM"]
        DocsDir["Diagramas y Arquitectura (/docs)"]
        AILogs["Bitácora (/IA.md) y Registros (/ai-logs)"]
    end

    Admin --> NextApp
    Issuer --> NextApp
    Student --> NextApp
    Verifier --> NextApp

    HashEngine -.->|"Hash SHA-256 (bytes32)"| Wallet
    NextApp -.->|"Publica / Consulta URI"| IPFS
    Wallet -->|"Transacciones firmadas / Lecturas RPC"| SC
    FoundryCLI -->|"Despliegue (Deploy.s.sol) y cast call"| SC
    IDE -.-> DocsDir
    IDE -.-> AILogs
```

---

## 2. Diagrama de Secuencia: Emisión, Verificación y Revocación

```mermaid
sequenceDiagram
    autonumber
    actor Admin as Administrador
    actor Uni as Institución Emisora
    participant Off as Módulo JSON / IPFS
    participant SC as AcademicCertification.sol
    actor Ver as Verificador / Estudiante

    Note over Admin,SC: Fase 1 — Gobernanza y habilitación del emisor
    Uni->>SC: registerIssuer(uniAddr, name, institutionId, metadataURI)
    SC-->>Uni: Emite IssuerRegistered (status: Active, isVerified: false)
    Admin->>SC: verifyIssuer(uniAddr)
    SC-->>Admin: Emite IssuerVerified (emisor autorizado)

    Note over Uni,SC: Fase 2 — Emisión de certificado (individual o por lotes)
    Uni->>Off: Construye JSON de credencial académica
    Off->>Off: Calcula certificateHash = SHA-256(JSON)
    Off-->>Uni: Retorna certificateHash (bytes32) y metadataURI
    Uni->>SC: issueCertificate(hash, recipient, type, program, expiryDate, uri)
    SC->>SC: Valida emisor Active+verificado, hash único y expiryDate válido
    SC-->>Uni: Retorna certificateId y emite CertificateIssued

    Note over Ver,SC: Fase 3 — Verificación pública (por JSON/Hash y por ID)
    Ver->>Off: Carga credencial JSON recibida y recalcula SHA-256
    Off-->>Ver: certificateHash (bytes32)
    Ver->>SC: verifyCertificate(certificateHash)
    SC->>SC: Evalúa estado efectivo (Revoked > Expired > Valid)
    SC-->>Ver: Retorna (isValid: true, Certificate) y emite CertificateVerified

    Ver->>SC: verifyCertificateById(certificateId)
    SC-->>Ver: Retorna (isValid: true, Certificate) y emite CertificateVerified

    Note over Uni,SC: Fase 4 — Revocación auditable con motivo
    Uni->>SC: revokeCertificate(certificateId, reason)
    SC->>SC: Verifica titularidad del emisor, motivo no vacío y no doble revocación
    SC->>SC: Marca status = Revoked y guarda struct Revocation
    SC-->>Uni: Emite CertificateRevoked

    Ver->>SC: verifyCertificate(certificateHash)
    SC-->>Ver: Retorna (isValid: false, status: Revoked)
    Ver->>SC: getRevocation(certificateId)
    SC-->>Ver: Retorna Revocation (revokedBy, reason, revocationDate)
```

---

## 3. Diagrama de Entidades y Clases del Contrato Inteligente

```mermaid
classDiagram
    class AcademicCertification {
        +address admin
        +uint256 certificateCounter
        +uint256 totalCertificatesIssued
        +uint256 totalCertificatesRevoked
        +uint256 totalIssuers
        +transferAdmin(address newAdmin)
        +registerIssuer(address, string, string, string)
        +verifyIssuer(address)
        +updateIssuerStatus(address, IssuerStatus)
        +getIssuer(address) Issuer
        +isAuthorizedIssuer(address) bool
        +issueCertificate(bytes32, address, CertificateType, string, uint256, string) uint256
        +batchIssueCertificates(BatchCertificateInput[]) uint256[]
        +verifyCertificate(bytes32) (bool, Certificate)
        +verifyCertificateById(uint256) (bool, Certificate)
        +getCertificate(uint256) Certificate
        +getCertificateByHash(bytes32) Certificate
        +certificateExists(bytes32) bool
        +isCertificateExpired(uint256) bool
        +revokeCertificate(uint256, string)
        +revokeCertificateByHash(bytes32, string)
        +getRevocation(uint256) Revocation
        +getRecipientCertificates(address) uint256[]
        +getRecipient(address) Recipient
        +getIssuerCertificates(address) uint256[]
    }

    class Issuer {
        <<struct>>
        +address issuerAddress
        +string name
        +string institutionId
        +string metadataURI
        +IssuerStatus status
        +bool isVerified
        +uint256 registeredDate
        +uint256 totalIssued
        +uint256 totalRevoked
    }

    class Certificate {
        <<struct>>
        +uint256 id
        +bytes32 certificateHash
        +address issuer
        +address recipient
        +CertificateType certificateType
        +string programName
        +uint256 issuedDate
        +uint256 expiryDate
        +CertificateStatus status
        +string metadataURI
    }

    class Revocation {
        <<struct>>
        +uint256 certificateId
        +bytes32 certificateHash
        +address revokedBy
        +string reason
        +uint256 revocationDate
    }

    class Recipient {
        <<struct>>
        +address recipientAddress
        +uint256[] certificateIds
        +uint256 totalReceived
    }

    class BatchCertificateInput {
        <<struct>>
        +bytes32 certificateHash
        +address recipient
        +CertificateType certificateType
        +string programName
        +uint256 expiryDate
        +string metadataURI
    }

    class CertificateType {
        <<enumeration>>
        Diploma
        Certificate
        Badge
        Transcript
        Recognition
        Professional
    }

    class CertificateStatus {
        <<enumeration>>
        Valid
        Revoked
        Expired
    }

    class IssuerStatus {
        <<enumeration>>
        Active
        Suspended
        Revoked
    }

    AcademicCertification "1" *-- "0..*" Issuer : issuers
    AcademicCertification "1" *-- "0..*" Certificate : certificates / hashToCertificateId
    AcademicCertification "1" *-- "0..*" Revocation : revocations
    AcademicCertification "1" *-- "0..*" Recipient : recipients
    AcademicCertification ..> BatchCertificateInput : recibe en lote

    Issuer "1" --> "0..*" Certificate : emite (issuerCertificates)
    Recipient "1" --> "0..*" Certificate : recibe (certificateIds)
    Certificate "1" o-- "0..1" Revocation : revocación auditable

    Issuer --> IssuerStatus : status
    Certificate --> CertificateType : certificateType
    Certificate --> CertificateStatus : status
    BatchCertificateInput --> CertificateType : certificateType
```
