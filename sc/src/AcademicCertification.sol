// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title AcademicCertification
 * @author Juan Rochat (PFM 4 - Certificación Académica Digital en Blockchain)
 * @notice Contrato inteligente para la emisión, verificación y revocación de certificados académicos digitales
 *         anclados mediante hash SHA-256 de la credencial/JSON en redes EVM.
 * @dev Arquitectura basada en gobernanza de emisores verificados por un administrador (`admin`).
 *      - Los datos personales sensibles permanecen off-chain; on-chain solo se almacena el hash SHA-256 y la `metadataURI`.
 *      - La expiración se evalúa dinámicamente frente a `block.timestamp` cuando `expiryDate != 0`.
 *      - Los getters de entidades inexistentes revierten explícitamente para evitar ambigüedad con valores enum por defecto (`0`).
 */
contract AcademicCertification {
    // =========================================================================
    // Enums
    // =========================================================================

    /// @notice Categorías admitidas de credenciales académicas.
    enum CertificateType {
        Diploma,
        Certificate,
        Badge,
        Transcript,
        Recognition,
        Professional
    }

    /// @notice Estados posibles del ciclo de vida de un certificado.
    enum CertificateStatus {
        Valid,
        Revoked,
        Expired
    }

    /// @notice Estados operativos de una institución emisora registrada.
    enum IssuerStatus {
        Active,
        Suspended,
        Revoked
    }

    // =========================================================================
    // Structs
    // =========================================================================

    /**
     * @notice Representa un certificado académico emitido en blockchain.
     * @param id Identificador numérico único y secuencial del certificado (comienza en 1).
     * @param certificateHash Hash SHA-256 (`bytes32`) del documento JSON/credencial off-chain.
     * @param issuer Dirección de la institución emisora que expidió el certificado.
     * @param recipient Dirección del titular/estudiante beneficiario del certificado.
     * @param certificateType Tipo de credencial académica.
     * @param programName Nombre del programa, titulación o curso acreditado.
     * @param issuedDate Marca de tiempo Unix de emisión.
     * @param expiryDate Marca de tiempo Unix de vencimiento (`0` indica que no expira).
     * @param status Estado del certificado (`Valid`, `Revoked` o `Expired`).
     * @param metadataURI URI (IPFS/HTTPS) hacia los metadatos o credencial pública.
     */
    struct Certificate {
        uint256 id;
        bytes32 certificateHash;
        address issuer;
        address recipient;
        CertificateType certificateType;
        string programName;
        uint256 issuedDate;
        uint256 expiryDate;
        CertificateStatus status;
        string metadataURI;
    }

    /**
     * @notice Representa una institución educativa o entidad emisora registrada.
     * @param issuerAddress Dirección EVM de la institución emisora.
     * @param name Nombre oficial de la institución.
     * @param institutionId Identificador institucional externo (código ministerial, ROR, etc.).
     * @param metadataURI URI de información pública y acreditación de la institución.
     * @param status Estado operativo actual del emisor (`Active`, `Suspended`, `Revoked`).
     * @param isVerified Indica si el administrador verificó oficialmente al emisor.
     * @param registeredDate Marca de tiempo Unix de registro.
     * @param totalIssued Cantidad acumulada de certificados emitidos por este emisor.
     * @param totalRevoked Cantidad acumulada de certificados revocados por este emisor.
     */
    struct Issuer {
        address issuerAddress;
        string name;
        string institutionId;
        string metadataURI;
        IssuerStatus status;
        bool isVerified;
        uint256 registeredDate;
        uint256 totalIssued;
        uint256 totalRevoked;
    }

    /**
     * @notice Resumen on-chain de credenciales asociadas a un beneficiario.
     * @param recipientAddress Dirección EVM del estudiante o beneficiario.
     * @param certificateIds Lista de IDs de certificados recibidos.
     * @param totalReceived Total histórico de certificados emitidos a favor del beneficiario.
     */
    struct Recipient {
        address recipientAddress;
        uint256[] certificateIds;
        uint256 totalReceived;
    }

    /**
     * @notice Registro auditable de la revocación de un certificado.
     * @param certificateId ID del certificado revocado.
     * @param certificateHash Hash SHA-256 del certificado revocado.
     * @param revokedBy Dirección del emisor que ejecutó la revocación.
     * @param reason Motivo explícito de la revocación.
     * @param revocationDate Marca de tiempo Unix en la que se revocó el certificado.
     */
    struct Revocation {
        uint256 certificateId;
        bytes32 certificateHash;
        address revokedBy;
        string reason;
        uint256 revocationDate;
    }

    /**
     * @notice Estructura de entrada para la emisión por lotes (`batchIssueCertificates`).
     * @param certificateHash Hash SHA-256 único de la credencial.
     * @param recipient Dirección del beneficiario.
     * @param certificateType Tipo de certificado.
     * @param programName Nombre del programa académico.
     * @param expiryDate Fecha de expiración Unix (`0` si no expira).
     * @param metadataURI URI de metadatos de la credencial.
     */
    struct BatchCertificateInput {
        bytes32 certificateHash;
        address recipient;
        CertificateType certificateType;
        string programName;
        uint256 expiryDate;
        string metadataURI;
    }

    // =========================================================================
    // Variables de Estado y Mappings
    // =========================================================================

    /// @notice Dirección del administrador con permisos de gobernanza sobre emisores.
    address public admin;

    /// @notice Contador secuencial para asignar IDs únicos de certificado (el primero es 1).
    uint256 public certificateCounter;

    /// @notice Total acumulado de certificados emitidos.
    uint256 public totalCertificatesIssued;

    /// @notice Total acumulado de certificados revocados.
    uint256 public totalCertificatesRevoked;

    /// @notice Total acumulado de emisores registrados.
    uint256 public totalIssuers;

    /// @notice Mapa de ID de certificado a su estructura `Certificate`.
    mapping(uint256 => Certificate) public certificates;

    /// @notice Índice inverso de hash SHA-256 de certificado a su ID (`0` si no existe).
    mapping(bytes32 => uint256) public hashToCertificateId;

    /// @notice Mapa de dirección de institución a su estructura `Issuer`.
    mapping(address => Issuer) public issuers;

    /// @notice Mapa de dirección de beneficiario a su estructura `Recipient`.
    mapping(address => Recipient) public recipients;

    /// @notice Mapa de ID de certificado a su registro de revocación `Revocation`.
    mapping(uint256 => Revocation) public revocations;

    /// @notice Lista de IDs de certificados emitidos por cada institución emisora.
    mapping(address => uint256[]) public issuerCertificates;

    /// @notice Control de unicidad para prevenir la emisión de hashes SHA-256 duplicados.
    mapping(bytes32 => bool) public usedHashes;

    // =========================================================================
    // Eventos
    // =========================================================================

    /// @notice Se emite cuando una institución queda registrada (pendiente de verificación por el administrador).
    event IssuerRegistered(
        address indexed issuerAddress,
        string name,
        string institutionId,
        uint256 registeredDate
    );

    /// @notice Se emite cuando el administrador verifica oficialmente a un emisor registrado.
    event IssuerVerified(
        address indexed issuerAddress,
        address indexed verifiedBy,
        uint256 timestamp
    );

    /// @notice Se emite cuando el administrador cambia el estado operativo de un emisor.
    event IssuerStatusChanged(
        address indexed issuerAddress,
        IssuerStatus previousStatus,
        IssuerStatus newStatus,
        address indexed changedBy
    );

    /// @notice Se emite al expedir un nuevo certificado académico.
    event CertificateIssued(
        uint256 indexed certificateId,
        bytes32 indexed certificateHash,
        address indexed issuer,
        address recipient,
        CertificateType certificateType,
        string programName,
        uint256 issuedDate,
        uint256 expiryDate
    );

    /// @notice Se emite cuando un emisor autorizado revoca un certificado propio indicando motivo.
    event CertificateRevoked(
        uint256 indexed certificateId,
        bytes32 indexed certificateHash,
        address indexed revokedBy,
        string reason,
        uint256 revocationDate
    );

    /// @notice Se emite al registrar una verificación on-chain de un certificado por hash o por ID.
    event CertificateVerified(
        uint256 indexed certificateId,
        bytes32 indexed certificateHash,
        address indexed verifier,
        bool isValid,
        uint256 timestamp
    );

    /// @notice Se emite cuando el rol de administrador se transfiere a una nueva dirección.
    event AdminTransferred(address indexed previousAdmin, address indexed newAdmin);

    // =========================================================================
    // Errores Personalizados
    // =========================================================================

    /// @notice Error lanzado cuando una cuenta distinta al administrador intenta ejecutar una acción restringida.
    error OnlyAdmin();

    /// @notice Error lanzado cuando el llamador no es un emisor registrado, verificado y en estado `Active`.
    error NotAuthorizedIssuer(address account);

    /// @notice Error lanzado cuando un tercero no autorizado intenta registrar a otra dirección como emisor.
    error UnauthorizedIssuerRegistration(address caller, address target);

    /// @notice Error lanzado cuando se proporciona `address(0)`.
    error ZeroAddress();

    /// @notice Error lanzado cuando un campo de texto obligatorio está vacío.
    error EmptyString(string field);

    /// @notice Error lanzado cuando se proporciona un hash `bytes32(0)`.
    error InvalidCertificateHash();

    /// @notice Error lanzado al intentar emitir un certificado con un hash SHA-256 ya registrado.
    error DuplicateCertificateHash(bytes32 certificateHash);

    /// @notice Error lanzado al intentar registrar una dirección de emisor que ya existe.
    error IssuerAlreadyRegistered(address issuer);

    /// @notice Error lanzado al operar sobre una institución no registrada.
    error IssuerNotRegistered(address issuer);

    /// @notice Error lanzado al intentar verificar un emisor que ya está verificado.
    error IssuerAlreadyVerified(address issuer);

    /// @notice Error lanzado al intentar asignar a un emisor el mismo estado que ya posee.
    error IssuerStatusUnchanged(IssuerStatus status);

    /// @notice Error lanzado al consultar u operar sobre un ID de certificado inexistente.
    error CertificateNotFound(uint256 certificateId);

    /// @notice Error lanzado al consultar u operar sobre un hash de certificado inexistente.
    error CertificateHashNotFound(bytes32 certificateHash);

    /// @notice Error lanzado al intentar revocar un certificado ya revocado.
    error CertificateAlreadyRevoked(uint256 certificateId);

    /// @notice Error lanzado al consultar una revocación para un certificado que no ha sido revocado.
    error CertificateNotRevoked(uint256 certificateId);

    /// @notice Error lanzado cuando un emisor intenta revocar un certificado emitido por otra institución.
    error UnauthorizedCertificateRevoker(address caller, address certificateIssuer);

    /// @notice Error lanzado cuando `expiryDate` es distinto de `0` y no es estrictamente futuro.
    error InvalidExpiryDate(uint256 expiryDate, uint256 currentTimestamp);

    /// @notice Error lanzado al invocar `batchIssueCertificates` con una lista vacía.
    error EmptyBatch();

    // =========================================================================
    // Modificadores
    // =========================================================================

    /// @dev Restringe la ejecución exclusivamente al administrador del contrato.
    modifier onlyAdmin() {
        _onlyAdmin();
        _;
    }

    /// @dev Restringe la ejecución a emisores registrados, verificados y en estado `Active`.
    modifier onlyAuthorizedIssuer() {
        _onlyAuthorizedIssuer();
        _;
    }

    // =========================================================================
    // Constructor y Administración
    // =========================================================================

    /**
     * @notice Inicializa el contrato asignando al desplegador como administrador inicial.
     */
    constructor() {
        admin = msg.sender;
    }

    /**
     * @notice Transfiere el rol de administrador a una nueva dirección válida.
     * @param newAdmin Nueva dirección de administrador (distinta de `address(0)`).
     */
    function transferAdmin(address newAdmin) external onlyAdmin {
        if (newAdmin == address(0)) {
            revert ZeroAddress();
        }
        address previousAdmin = admin;
        admin = newAdmin;
        emit AdminTransferred(previousAdmin, newAdmin);
    }

    // =========================================================================
    // Gestión de Emisores
    // =========================================================================

    /**
     * @notice Registra una nueva institución emisora en el sistema (requiere posterior verificación por `admin`).
     * @dev Puede ser invocada por la propia institución (`msg.sender == issuerAddress`) o por el administrador.
     *      El emisor comienza con estado `IssuerStatus.Active` y `isVerified = false`.
     * @param issuerAddress Dirección EVM de la institución emisora.
     * @param name Nombre oficial de la institución.
     * @param institutionId Identificador institucional único o código de acreditación.
     * @param metadataURI URI con metadatos institucionales (puede estar vacío si no aplica).
     */
    function registerIssuer(
        address issuerAddress,
        string calldata name,
        string calldata institutionId,
        string calldata metadataURI
    ) external {
        if (issuerAddress == address(0)) {
            revert ZeroAddress();
        }
        if (msg.sender != admin && msg.sender != issuerAddress) {
            revert UnauthorizedIssuerRegistration(msg.sender, issuerAddress);
        }
        if (issuers[issuerAddress].registeredDate != 0) {
            revert IssuerAlreadyRegistered(issuerAddress);
        }
        if (bytes(name).length == 0) {
            revert EmptyString("name");
        }
        if (bytes(institutionId).length == 0) {
            revert EmptyString("institutionId");
        }

        issuers[issuerAddress] = Issuer({
            issuerAddress: issuerAddress,
            name: name,
            institutionId: institutionId,
            metadataURI: metadataURI,
            status: IssuerStatus.Active,
            isVerified: false,
            registeredDate: block.timestamp,
            totalIssued: 0,
            totalRevoked: 0
        });

        unchecked {
            ++totalIssuers;
        }

        emit IssuerRegistered(issuerAddress, name, institutionId, block.timestamp);
    }

    /**
     * @notice Verifica oficialmente a un emisor previamente registrado para habilitarlo a emitir certificados.
     * @dev Solo ejecutable por el administrador (`admin`).
     * @param issuerAddress Dirección del emisor registrado a verificar.
     */
    function verifyIssuer(address issuerAddress) external onlyAdmin {
        if (issuerAddress == address(0)) {
            revert ZeroAddress();
        }
        Issuer storage issuer = issuers[issuerAddress];
        if (issuer.registeredDate == 0) {
            revert IssuerNotRegistered(issuerAddress);
        }
        if (issuer.isVerified) {
            revert IssuerAlreadyVerified(issuerAddress);
        }

        issuer.isVerified = true;

        emit IssuerVerified(issuerAddress, msg.sender, block.timestamp);
    }

    /**
     * @notice Actualiza el estado operativo de un emisor (`Active`, `Suspended` o `Revoked`).
     * @dev Solo ejecutable por el administrador (`admin`). Suspender o revocar a un emisor impide nuevas
     *      emisiones y revocaciones, sin invalidar retroactivamente certificados válidos ya expedidos.
     * @param issuerAddress Dirección del emisor registrado.
     * @param newStatus Nuevo estado operativo del emisor.
     */
    function updateIssuerStatus(address issuerAddress, IssuerStatus newStatus) external onlyAdmin {
        if (issuerAddress == address(0)) {
            revert ZeroAddress();
        }
        Issuer storage issuer = issuers[issuerAddress];
        if (issuer.registeredDate == 0) {
            revert IssuerNotRegistered(issuerAddress);
        }
        if (issuer.status == newStatus) {
            revert IssuerStatusUnchanged(newStatus);
        }

        IssuerStatus previousStatus = issuer.status;
        issuer.status = newStatus;

        emit IssuerStatusChanged(issuerAddress, previousStatus, newStatus, msg.sender);
    }

    /**
     * @notice Obtiene los datos completos de una institución emisora registrada.
     * @param issuerAddress Dirección del emisor a consultar.
     * @return issuer Estructura `Issuer` con la información institucional.
     */
    function getIssuer(address issuerAddress) external view returns (Issuer memory issuer) {
        if (issuerAddress == address(0)) {
            revert ZeroAddress();
        }
        issuer = issuers[issuerAddress];
        if (issuer.registeredDate == 0) {
            revert IssuerNotRegistered(issuerAddress);
        }
    }

    /**
     * @notice Comprueba si una dirección corresponde a un emisor autorizado para emitir y revocar certificados.
     * @param issuerAddress Dirección a evaluar.
     * @return authorized `true` si el emisor está registrado, verificado y en estado `Active`.
     */
    function isAuthorizedIssuer(address issuerAddress) external view returns (bool authorized) {
        return _isAuthorizedIssuer(issuerAddress);
    }

    // =========================================================================
    // Emisión de Certificados
    // =========================================================================

    /**
     * @notice Emite un certificado académico individual anclado mediante su hash SHA-256.
     * @dev Solo ejecutable por un emisor en estado `Active` y verificado. Previene hashes duplicados y dirección cero.
     * @param certificateHash Hash SHA-256 del documento/JSON de la credencial (no puede ser `bytes32(0)` ni repetido).
     * @param recipient Dirección EVM del beneficiario (distinta de `address(0)`).
     * @param certificateType Tipo de certificado (`Diploma`, `Certificate`, `Badge`, `Transcript`, `Recognition`, `Professional`).
     * @param programName Nombre del programa o titulación acreditada.
     * @param expiryDate Marca de tiempo Unix de vencimiento (`0` para certificados sin vencimiento).
     * @param metadataURI URI de los metadatos de la credencial (IPFS/HTTPS).
     * @return certificateId Identificador numérico asignado al nuevo certificado.
     */
    function issueCertificate(
        bytes32 certificateHash,
        address recipient,
        CertificateType certificateType,
        string calldata programName,
        uint256 expiryDate,
        string calldata metadataURI
    ) external onlyAuthorizedIssuer returns (uint256 certificateId) {
        certificateId = _issueCertificate(
            certificateHash,
            recipient,
            certificateType,
            programName,
            expiryDate,
            metadataURI
        );
    }

    /**
     * @notice Emite múltiples certificados académicos de forma atómica en una sola transacción.
     * @dev Si cualquier elemento del lote falla las validaciones (hash duplicado, dirección cero, expiración inválida, etc.),
     *      se revierte toda la operación.
     * @param inputs Arreglo de estructuras `BatchCertificateInput` con los datos de cada certificado a expedir.
     * @return certificateIds Arreglo con los IDs secuenciales asignados a cada certificado emitido.
     */
    function batchIssueCertificates(
        BatchCertificateInput[] calldata inputs
    ) external onlyAuthorizedIssuer returns (uint256[] memory certificateIds) {
        uint256 length = inputs.length;
        if (length == 0) {
            revert EmptyBatch();
        }

        certificateIds = new uint256[](length);
        for (uint256 i = 0; i < length; ) {
            BatchCertificateInput calldata item = inputs[i];
            certificateIds[i] = _issueCertificate(
                item.certificateHash,
                item.recipient,
                item.certificateType,
                item.programName,
                item.expiryDate,
                item.metadataURI
            );
            unchecked {
                ++i;
            }
        }
    }

    // =========================================================================
    // Verificación y Consultas de Certificados
    // =========================================================================

    /**
     * @notice Verifica la autenticidad y vigencia de un certificado a partir de su hash SHA-256 y emite el evento de auditoría.
     * @dev Si el hash no existe, retorna `(false, emptyCert)` y registra el intento en `CertificateVerified`.
     *      Si el certificado venció, sincroniza su estado efectivo a `Expired` y retorna `isValid = false`.
     * @param certificateHash Hash SHA-256 de la credencial a verificar.
     * @return isValid `true` si el certificado existe, no está revocado y no ha expirado.
     * @return certificate Estructura `Certificate` con su estado efectivo actualizado (vacía si no existe).
     */
    function verifyCertificate(
        bytes32 certificateHash
    ) external returns (bool isValid, Certificate memory certificate) {
        if (certificateHash == bytes32(0)) {
            revert InvalidCertificateHash();
        }

        uint256 certificateId = hashToCertificateId[certificateHash];
        if (certificateId == 0) {
            emit CertificateVerified(0, certificateHash, msg.sender, false, block.timestamp);
            return (false, certificate);
        }

        return _verifyExistingCertificate(certificateId);
    }

    /**
     * @notice Verifica la autenticidad y vigencia de un certificado a partir de su ID y emite el evento de auditoría.
     * @dev Si el ID no existe, retorna `(false, emptyCert)` y registra el evento `CertificateVerified`.
     * @param certificateId Identificador numérico del certificado a verificar.
     * @return isValid `true` si el certificado existe, no está revocado y no ha expirado.
     * @return certificate Estructura `Certificate` con su estado efectivo actualizado (vacía si no existe).
     */
    function verifyCertificateById(
        uint256 certificateId
    ) external returns (bool isValid, Certificate memory certificate) {
        if (certificates[certificateId].id == 0) {
            emit CertificateVerified(certificateId, bytes32(0), msg.sender, false, block.timestamp);
            return (false, certificate);
        }

        return _verifyExistingCertificate(certificateId);
    }

    /**
     * @notice Recupera un certificado por su ID con el estado efectivo calculado en tiempo real.
     * @param certificateId Identificador numérico del certificado.
     * @return certificate Estructura `Certificate` con `status` actualizado si ha expirado.
     */
    function getCertificate(uint256 certificateId) external view returns (Certificate memory certificate) {
        Certificate storage stored = certificates[certificateId];
        if (stored.id == 0) {
            revert CertificateNotFound(certificateId);
        }

        certificate = stored;
        certificate.status = _computeEffectiveStatus(stored);
    }

    /**
     * @notice Recupera un certificado por su hash SHA-256 con el estado efectivo calculado en tiempo real.
     * @param certificateHash Hash SHA-256 del certificado.
     * @return certificate Estructura `Certificate` con `status` actualizado si ha expirado.
     */
    function getCertificateByHash(
        bytes32 certificateHash
    ) external view returns (Certificate memory certificate) {
        if (certificateHash == bytes32(0)) {
            revert InvalidCertificateHash();
        }

        uint256 certificateId = hashToCertificateId[certificateHash];
        if (certificateId == 0) {
            revert CertificateHashNotFound(certificateHash);
        }

        Certificate storage stored = certificates[certificateId];
        certificate = stored;
        certificate.status = _computeEffectiveStatus(stored);
    }

    /**
     * @notice Comprueba si existe un certificado registrado para un hash SHA-256 determinado.
     * @param certificateHash Hash SHA-256 a consultar.
     * @return exists `true` si el hash ya fue registrado en el contrato.
     */
    function certificateExists(bytes32 certificateHash) external view returns (bool exists) {
        return usedHashes[certificateHash];
    }

    /**
     * @notice Indica si un certificado existente ha alcanzado o superado su fecha de vencimiento.
     * @param certificateId Identificador numérico del certificado.
     * @return expired `true` si tiene `expiryDate != 0` y `block.timestamp >= expiryDate`.
     */
    function isCertificateExpired(uint256 certificateId) external view returns (bool expired) {
        Certificate storage stored = certificates[certificateId];
        if (stored.id == 0) {
            revert CertificateNotFound(certificateId);
        }

        return stored.expiryDate != 0 && block.timestamp >= stored.expiryDate;
    }

    // =========================================================================
    // Revocación de Certificados
    // =========================================================================

    /**
     * @notice Revoca un certificado por su ID registrando el motivo de forma permanente.
     * @dev Solo el emisor original (en estado `Active` y verificado) puede revocar sus propios certificados.
     *      Previene revocar un certificado más de una vez.
     * @param certificateId Identificador numérico del certificado a revocar.
     * @param reason Motivo auditable de la revocación (no puede estar vacío).
     */
    function revokeCertificate(
        uint256 certificateId,
        string calldata reason
    ) external onlyAuthorizedIssuer {
        _revokeCertificate(certificateId, reason);
    }

    /**
     * @notice Revoca un certificado localizándolo por su hash SHA-256 y registrando el motivo.
     * @dev Solo el emisor original (en estado `Active` y verificado) puede revocar sus propios certificados.
     * @param certificateHash Hash SHA-256 del certificado a revocar.
     * @param reason Motivo auditable de la revocación (no puede estar vacío).
     */
    function revokeCertificateByHash(
        bytes32 certificateHash,
        string calldata reason
    ) external onlyAuthorizedIssuer {
        if (certificateHash == bytes32(0)) {
            revert InvalidCertificateHash();
        }

        uint256 certificateId = hashToCertificateId[certificateHash];
        if (certificateId == 0) {
            revert CertificateHashNotFound(certificateHash);
        }

        _revokeCertificate(certificateId, reason);
    }

    /**
     * @notice Consulta el registro de revocación de un certificado revocado.
     * @param certificateId Identificador numérico del certificado.
     * @return revocation Estructura `Revocation` con motivo, ejecutor y fecha de revocación.
     */
    function getRevocation(uint256 certificateId) external view returns (Revocation memory revocation) {
        if (certificates[certificateId].id == 0) {
            revert CertificateNotFound(certificateId);
        }
        revocation = revocations[certificateId];
        if (revocation.revocationDate == 0) {
            revert CertificateNotRevoked(certificateId);
        }
    }

    // =========================================================================
    // Consultas por Beneficiario y Emisor
    // =========================================================================

    /**
     * @notice Devuelve todos los IDs de certificados emitidos a favor de un beneficiario.
     * @param recipient Dirección EVM del beneficiario.
     * @return certificateIds Arreglo de IDs de certificados recibidos.
     */
    function getRecipientCertificates(
        address recipient
    ) external view returns (uint256[] memory certificateIds) {
        if (recipient == address(0)) {
            revert ZeroAddress();
        }
        return recipients[recipient].certificateIds;
    }

    /**
     * @notice Devuelve el perfil resumido (`Recipient`) de un beneficiario.
     * @param recipient Dirección EVM del beneficiario.
     * @return recipientData Estructura `Recipient` con sus IDs y conteo total.
     */
    function getRecipient(address recipient) external view returns (Recipient memory recipientData) {
        if (recipient == address(0)) {
            revert ZeroAddress();
        }
        return recipients[recipient];
    }

    /**
     * @notice Devuelve todos los IDs de certificados expedidos por una institución emisora.
     * @param issuerAddress Dirección EVM de la institución emisora.
     * @return certificateIds Arreglo de IDs de certificados emitidos por dicha institución.
     */
    function getIssuerCertificates(
        address issuerAddress
    ) external view returns (uint256[] memory certificateIds) {
        if (issuerAddress == address(0)) {
            revert ZeroAddress();
        }
        return issuerCertificates[issuerAddress];
    }

    // =========================================================================
    // Funciones Internas
    // =========================================================================

    /**
     * @dev Valida que el llamador sea el administrador (encapsulado para reducir tamaño del bytecode).
     */
    function _onlyAdmin() internal view {
        if (msg.sender != admin) {
            revert OnlyAdmin();
        }
    }

    /**
     * @dev Valida que el llamador sea un emisor autorizado (encapsulado para reducir tamaño del bytecode).
     */
    function _onlyAuthorizedIssuer() internal view {
        if (!_isAuthorizedIssuer(msg.sender)) {
            revert NotAuthorizedIssuer(msg.sender);
        }
    }

    /**
     * @dev Evalúa si una cuenta está registrada, verificada y activa como emisor.
     */
    function _isAuthorizedIssuer(address account) internal view returns (bool) {
        Issuer storage issuer = issuers[account];
        return
            issuer.registeredDate != 0 &&
            issuer.isVerified &&
            issuer.status == IssuerStatus.Active;
    }

    /**
     * @dev Valida parámetros y persiste un nuevo certificado en almacenamiento.
     */
    function _issueCertificate(
        bytes32 certificateHash,
        address recipient,
        CertificateType certificateType,
        string calldata programName,
        uint256 expiryDate,
        string calldata metadataURI
    ) internal returns (uint256 certificateId) {
        if (certificateHash == bytes32(0)) {
            revert InvalidCertificateHash();
        }
        if (usedHashes[certificateHash]) {
            revert DuplicateCertificateHash(certificateHash);
        }
        if (recipient == address(0)) {
            revert ZeroAddress();
        }
        if (bytes(programName).length == 0) {
            revert EmptyString("programName");
        }
        if (bytes(metadataURI).length == 0) {
            revert EmptyString("metadataURI");
        }
        if (expiryDate != 0 && expiryDate <= block.timestamp) {
            revert InvalidExpiryDate(expiryDate, block.timestamp);
        }

        unchecked {
            certificateId = ++certificateCounter;
            ++totalCertificatesIssued;
        }

        certificates[certificateId] = Certificate({
            id: certificateId,
            certificateHash: certificateHash,
            issuer: msg.sender,
            recipient: recipient,
            certificateType: certificateType,
            programName: programName,
            issuedDate: block.timestamp,
            expiryDate: expiryDate,
            status: CertificateStatus.Valid,
            metadataURI: metadataURI
        });

        hashToCertificateId[certificateHash] = certificateId;
        usedHashes[certificateHash] = true;

        issuerCertificates[msg.sender].push(certificateId);
        unchecked {
            ++issuers[msg.sender].totalIssued;
        }

        Recipient storage recipientRecord = recipients[recipient];
        if (recipientRecord.recipientAddress == address(0)) {
            recipientRecord.recipientAddress = recipient;
        }
        recipientRecord.certificateIds.push(certificateId);
        unchecked {
            ++recipientRecord.totalReceived;
        }

        emit CertificateIssued(
            certificateId,
            certificateHash,
            msg.sender,
            recipient,
            certificateType,
            programName,
            block.timestamp,
            expiryDate
        );
    }

    /**
     * @dev Verifica un certificado existente, actualiza estado a `Expired` si venció y emite `CertificateVerified`.
     */
    function _verifyExistingCertificate(
        uint256 certificateId
    ) internal returns (bool isValid, Certificate memory certificate) {
        Certificate storage stored = certificates[certificateId];
        CertificateStatus effectiveStatus = _computeEffectiveStatus(stored);

        // Sincroniza el almacenamiento si el certificado ha vencido por paso del tiempo
        if (stored.status == CertificateStatus.Valid && effectiveStatus == CertificateStatus.Expired) {
            stored.status = CertificateStatus.Expired;
        }

        certificate = stored;
        certificate.status = effectiveStatus;
        isValid = (effectiveStatus == CertificateStatus.Valid);

        emit CertificateVerified(
            certificateId,
            stored.certificateHash,
            msg.sender,
            isValid,
            block.timestamp
        );
    }

    /**
     * @dev Ejecuta la revocación validando titularidad del emisor, motivo no vacío y ausencia de doble revocación.
     */
    function _revokeCertificate(uint256 certificateId, string calldata reason) internal {
        Certificate storage stored = certificates[certificateId];
        if (stored.id == 0) {
            revert CertificateNotFound(certificateId);
        }
        if (stored.issuer != msg.sender) {
            revert UnauthorizedCertificateRevoker(msg.sender, stored.issuer);
        }
        if (stored.status == CertificateStatus.Revoked) {
            revert CertificateAlreadyRevoked(certificateId);
        }
        if (bytes(reason).length == 0) {
            revert EmptyString("reason");
        }

        stored.status = CertificateStatus.Revoked;

        revocations[certificateId] = Revocation({
            certificateId: certificateId,
            certificateHash: stored.certificateHash,
            revokedBy: msg.sender,
            reason: reason,
            revocationDate: block.timestamp
        });

        unchecked {
            ++issuers[msg.sender].totalRevoked;
            ++totalCertificatesRevoked;
        }

        emit CertificateRevoked(
            certificateId,
            stored.certificateHash,
            msg.sender,
            reason,
            block.timestamp
        );
    }

    /**
     * @dev Calcula el estado efectivo del certificado: `Revoked` prevalece sobre `Expired`.
     */
    function _computeEffectiveStatus(
        Certificate storage stored
    ) internal view returns (CertificateStatus) {
        if (stored.status == CertificateStatus.Revoked) {
            return CertificateStatus.Revoked;
        }
        if (stored.expiryDate != 0 && block.timestamp >= stored.expiryDate) {
            return CertificateStatus.Expired;
        }
        return CertificateStatus.Valid;
    }
}
