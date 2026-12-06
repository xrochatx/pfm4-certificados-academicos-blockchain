// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {AcademicCertification} from "../src/AcademicCertification.sol";

/**
 * @title AcademicCertificationTest
 * @notice Suite completa de pruebas unitarias, de flujo integral y fuzzing para `AcademicCertification`.
 */
contract AcademicCertificationTest is Test {
    AcademicCertification internal certContract;

    address internal admin;
    address internal universityA;
    address internal universityB;
    address internal student1;
    address internal student2;
    address internal stranger;

    bytes32 internal hash1;
    bytes32 internal hash2;
    bytes32 internal hash3;
    bytes32 internal hashUnknown;

    string internal constant URI_1 = "ipfs://QmCertMetadataHash1";
    string internal constant URI_2 = "ipfs://QmCertMetadataHash2";
    string internal constant URI_3 = "ipfs://QmCertMetadataHash3";
    string internal constant UNI_A_URI = "https://universidad-a.edu/issuer.json";
    string internal constant UNI_B_URI = "https://universidad-b.edu/issuer.json";

    /// @notice Inicializa el entorno limpio de pruebas antes de cada caso.
    function setUp() public {
        admin = makeAddr("admin");
        universityA = makeAddr("universityA");
        universityB = makeAddr("universityB");
        student1 = makeAddr("student1");
        student2 = makeAddr("student2");
        stranger = makeAddr("stranger");

        hash1 = sha256('{"student":"Alice","program":"Master Web3","year":2026}');
        hash2 = sha256('{"student":"Bob","program":"Smart Contracts Security","year":2026}');
        hash3 = sha256('{"student":"Alice","program":"Zero Knowledge Proofs","year":2026}');
        hashUnknown = sha256('{"unknown":true}');

        vm.warp(1_770_000_000);

        vm.prank(admin);
        certContract = new AcademicCertification();
    }

    // =========================================================================
    // Helpers internos de prueba
    // =========================================================================

    function _registerAndVerifyIssuer(
        address issuerAddr,
        string memory name,
        string memory institutionId,
        string memory metadataURI
    ) internal {
        vm.prank(issuerAddr);
        certContract.registerIssuer(issuerAddr, name, institutionId, metadataURI);

        vm.prank(admin);
        certContract.verifyIssuer(issuerAddr);
    }

    // =========================================================================
    // 1. Despliegue y Administración
    // =========================================================================

    function test_InitialState() public view {
        assertEq(certContract.admin(), admin);
        assertEq(certContract.certificateCounter(), 0);
        assertEq(certContract.totalCertificatesIssued(), 0);
        assertEq(certContract.totalCertificatesRevoked(), 0);
        assertEq(certContract.totalIssuers(), 0);
    }

    function test_TransferAdmin_Success() public {
        address newAdmin = makeAddr("newAdmin");

        vm.expectEmit(true, true, false, false);
        emit AcademicCertification.AdminTransferred(admin, newAdmin);

        vm.prank(admin);
        certContract.transferAdmin(newAdmin);

        assertEq(certContract.admin(), newAdmin);

        // El antiguo admin ya no puede verificar emisores
        vm.prank(universityA);
        certContract.registerIssuer(universityA, "Universidad A", "UNI-A-001", UNI_A_URI);

        vm.prank(admin);
        vm.expectRevert(AcademicCertification.OnlyAdmin.selector);
        certContract.verifyIssuer(universityA);

        // El nuevo admin sí puede verificar
        vm.prank(newAdmin);
        certContract.verifyIssuer(universityA);
        assertTrue(certContract.isAuthorizedIssuer(universityA));
    }

    function test_TransferAdmin_RevertsOnNonAdminAndZeroAddress() public {
        vm.prank(stranger);
        vm.expectRevert(AcademicCertification.OnlyAdmin.selector);
        certContract.transferAdmin(stranger);

        vm.prank(admin);
        vm.expectRevert(AcademicCertification.ZeroAddress.selector);
        certContract.transferAdmin(address(0));
    }

    // =========================================================================
    // 2. Gestión de Emisores (Registro, Verificación y Estados)
    // =========================================================================

    function test_RegisterIssuer_SelfRegistration() public {
        vm.expectEmit(true, false, false, true);
        emit AcademicCertification.IssuerRegistered(
            universityA,
            "Universidad Politecnica",
            "ES-UPM-001",
            block.timestamp
        );

        vm.prank(universityA);
        certContract.registerIssuer(universityA, "Universidad Politecnica", "ES-UPM-001", UNI_A_URI);

        AcademicCertification.Issuer memory issuer = certContract.getIssuer(universityA);
        assertEq(issuer.issuerAddress, universityA);
        assertEq(issuer.name, "Universidad Politecnica");
        assertEq(issuer.institutionId, "ES-UPM-001");
        assertEq(issuer.metadataURI, UNI_A_URI);
        assertEq(uint256(issuer.status), uint256(AcademicCertification.IssuerStatus.Active));
        assertFalse(issuer.isVerified);
        assertEq(issuer.registeredDate, block.timestamp);
        assertEq(issuer.totalIssued, 0);
        assertEq(issuer.totalRevoked, 0);
        assertEq(certContract.totalIssuers(), 1);
        assertFalse(certContract.isAuthorizedIssuer(universityA));
    }

    function test_RegisterIssuer_ByAdmin() public {
        vm.prank(admin);
        certContract.registerIssuer(universityB, "Instituto Web3", "INT-W3-002", UNI_B_URI);

        AcademicCertification.Issuer memory issuer = certContract.getIssuer(universityB);
        assertEq(issuer.issuerAddress, universityB);
        assertFalse(issuer.isVerified);
        assertFalse(certContract.isAuthorizedIssuer(universityB));
    }

    function test_RegisterIssuer_RevertsForUnauthorizedThirdParty() public {
        vm.prank(stranger);
        vm.expectRevert(
            abi.encodeWithSelector(
                AcademicCertification.UnauthorizedIssuerRegistration.selector,
                stranger,
                universityA
            )
        );
        certContract.registerIssuer(universityA, "Fake Uni", "FAKE-1", UNI_A_URI);
    }

    function test_RegisterIssuer_RevertsOnInvalidInputsAndDuplicate() public {
        vm.prank(admin);
        vm.expectRevert(AcademicCertification.ZeroAddress.selector);
        certContract.registerIssuer(address(0), "Zero Uni", "ZERO-1", UNI_A_URI);

        vm.prank(universityA);
        vm.expectRevert(abi.encodeWithSelector(AcademicCertification.EmptyString.selector, "name"));
        certContract.registerIssuer(universityA, "", "UNI-1", UNI_A_URI);

        vm.prank(universityA);
        vm.expectRevert(
            abi.encodeWithSelector(AcademicCertification.EmptyString.selector, "institutionId")
        );
        certContract.registerIssuer(universityA, "Universidad A", "", UNI_A_URI);

        vm.prank(universityA);
        certContract.registerIssuer(universityA, "Universidad A", "UNI-1", UNI_A_URI);

        vm.prank(admin);
        vm.expectRevert(
            abi.encodeWithSelector(AcademicCertification.IssuerAlreadyRegistered.selector, universityA)
        );
        certContract.registerIssuer(universityA, "Universidad A Dup", "UNI-1B", UNI_A_URI);
    }

    function test_VerifyIssuer_Success() public {
        vm.prank(universityA);
        certContract.registerIssuer(universityA, "Universidad A", "UNI-A", UNI_A_URI);

        vm.expectEmit(true, true, false, true);
        emit AcademicCertification.IssuerVerified(universityA, admin, block.timestamp);

        vm.prank(admin);
        certContract.verifyIssuer(universityA);

        AcademicCertification.Issuer memory issuer = certContract.getIssuer(universityA);
        assertTrue(issuer.isVerified);
        assertTrue(certContract.isAuthorizedIssuer(universityA));
    }

    function test_VerifyIssuer_RevertsForNonAdminAndInvalidCases() public {
        vm.prank(universityA);
        certContract.registerIssuer(universityA, "Universidad A", "UNI-A", UNI_A_URI);

        // Un tercero o el propio emisor no puede autoverificarse
        vm.prank(universityA);
        vm.expectRevert(AcademicCertification.OnlyAdmin.selector);
        certContract.verifyIssuer(universityA);

        vm.prank(stranger);
        vm.expectRevert(AcademicCertification.OnlyAdmin.selector);
        certContract.verifyIssuer(universityA);

        // Dirección cero
        vm.prank(admin);
        vm.expectRevert(AcademicCertification.ZeroAddress.selector);
        certContract.verifyIssuer(address(0));

        // Emisor no registrado
        vm.prank(admin);
        vm.expectRevert(
            abi.encodeWithSelector(AcademicCertification.IssuerNotRegistered.selector, universityB)
        );
        certContract.verifyIssuer(universityB);

        // Doble verificación
        vm.prank(admin);
        certContract.verifyIssuer(universityA);

        vm.prank(admin);
        vm.expectRevert(
            abi.encodeWithSelector(AcademicCertification.IssuerAlreadyVerified.selector, universityA)
        );
        certContract.verifyIssuer(universityA);
    }

    function test_UpdateIssuerStatus_TransitionsAndAccessControl() public {
        _registerAndVerifyIssuer(universityA, "Universidad A", "UNI-A", UNI_A_URI);
        assertTrue(certContract.isAuthorizedIssuer(universityA));

        // No admin no puede cambiar estado
        vm.prank(stranger);
        vm.expectRevert(AcademicCertification.OnlyAdmin.selector);
        certContract.updateIssuerStatus(universityA, AcademicCertification.IssuerStatus.Suspended);

        // Active -> Suspended
        vm.expectEmit(true, true, false, true);
        emit AcademicCertification.IssuerStatusChanged(
            universityA,
            AcademicCertification.IssuerStatus.Active,
            AcademicCertification.IssuerStatus.Suspended,
            admin
        );
        vm.prank(admin);
        certContract.updateIssuerStatus(universityA, AcademicCertification.IssuerStatus.Suspended);
        assertFalse(certContract.isAuthorizedIssuer(universityA));

        // Mismo estado revierte
        vm.prank(admin);
        vm.expectRevert(
            abi.encodeWithSelector(
                AcademicCertification.IssuerStatusUnchanged.selector,
                AcademicCertification.IssuerStatus.Suspended
            )
        );
        certContract.updateIssuerStatus(universityA, AcademicCertification.IssuerStatus.Suspended);

        // Suspended -> Active
        vm.prank(admin);
        certContract.updateIssuerStatus(universityA, AcademicCertification.IssuerStatus.Active);
        assertTrue(certContract.isAuthorizedIssuer(universityA));

        // Active -> Revoked
        vm.prank(admin);
        certContract.updateIssuerStatus(universityA, AcademicCertification.IssuerStatus.Revoked);
        assertFalse(certContract.isAuthorizedIssuer(universityA));
        assertEq(
            uint256(certContract.getIssuer(universityA).status),
            uint256(AcademicCertification.IssuerStatus.Revoked)
        );
    }

    function test_GetIssuer_RevertsOnZeroAndUnregistered() public {
        vm.expectRevert(AcademicCertification.ZeroAddress.selector);
        certContract.getIssuer(address(0));

        vm.expectRevert(
            abi.encodeWithSelector(AcademicCertification.IssuerNotRegistered.selector, stranger)
        );
        certContract.getIssuer(stranger);
    }

    // =========================================================================
    // 3. Emisión Individual de Certificados
    // =========================================================================

    function test_IssueCertificate_Success() public {
        _registerAndVerifyIssuer(universityA, "Universidad A", "UNI-A", UNI_A_URI);
        uint256 expiry = block.timestamp + 365 days;

        vm.expectEmit(true, true, true, true);
        emit AcademicCertification.CertificateIssued(
            1,
            hash1,
            universityA,
            student1,
            AcademicCertification.CertificateType.Diploma,
            "Master en Blockchain y Web3",
            block.timestamp,
            expiry
        );

        vm.prank(universityA);
        uint256 certId = certContract.issueCertificate(
            hash1,
            student1,
            AcademicCertification.CertificateType.Diploma,
            "Master en Blockchain y Web3",
            expiry,
            URI_1
        );

        assertEq(certId, 1);
        assertEq(certContract.certificateCounter(), 1);
        assertEq(certContract.totalCertificatesIssued(), 1);
        assertEq(certContract.hashToCertificateId(hash1), 1);
        assertTrue(certContract.usedHashes(hash1));
        assertTrue(certContract.certificateExists(hash1));

        AcademicCertification.Certificate memory cert = certContract.getCertificate(1);
        assertEq(cert.id, 1);
        assertEq(cert.certificateHash, hash1);
        assertEq(cert.issuer, universityA);
        assertEq(cert.recipient, student1);
        assertEq(uint256(cert.certificateType), uint256(AcademicCertification.CertificateType.Diploma));
        assertEq(cert.programName, "Master en Blockchain y Web3");
        assertEq(cert.issuedDate, block.timestamp);
        assertEq(cert.expiryDate, expiry);
        assertEq(uint256(cert.status), uint256(AcademicCertification.CertificateStatus.Valid));
        assertEq(cert.metadataURI, URI_1);

        // Verifica que getCertificateByHash coincide
        AcademicCertification.Certificate memory certByHash = certContract.getCertificateByHash(hash1);
        assertEq(certByHash.id, cert.id);
        assertEq(certByHash.recipient, student1);

        // Verifica índices de emisor y beneficiario
        uint256[] memory issuerIds = certContract.getIssuerCertificates(universityA);
        assertEq(issuerIds.length, 1);
        assertEq(issuerIds[0], 1);

        uint256[] memory recipientIds = certContract.getRecipientCertificates(student1);
        assertEq(recipientIds.length, 1);
        assertEq(recipientIds[0], 1);

        AcademicCertification.Recipient memory recipientInfo = certContract.getRecipient(student1);
        assertEq(recipientInfo.recipientAddress, student1);
        assertEq(recipientInfo.totalReceived, 1);

        AcademicCertification.Issuer memory issuerInfo = certContract.getIssuer(universityA);
        assertEq(issuerInfo.totalIssued, 1);
    }

    function test_IssueCertificate_SupportsAllCertificateTypes() public {
        _registerAndVerifyIssuer(universityA, "Universidad A", "UNI-A", UNI_A_URI);

        AcademicCertification.CertificateType[6] memory types = [
            AcademicCertification.CertificateType.Diploma,
            AcademicCertification.CertificateType.Certificate,
            AcademicCertification.CertificateType.Badge,
            AcademicCertification.CertificateType.Transcript,
            AcademicCertification.CertificateType.Recognition,
            AcademicCertification.CertificateType.Professional
        ];

        for (uint256 i = 0; i < types.length; i++) {
            bytes32 h = sha256(abi.encodePacked("cert-type-", i));
            vm.prank(universityA);
            uint256 id = certContract.issueCertificate(
                h,
                student1,
                types[i],
                "Programa Academico",
                0,
                URI_1
            );
            assertEq(uint256(certContract.getCertificate(id).certificateType), uint256(types[i]));
        }

        assertEq(certContract.getRecipientCertificates(student1).length, 6);
    }

    function test_IssueCertificate_RevertsForUnauthorizedIssuers() public {
        // 1. No registrado
        vm.prank(stranger);
        vm.expectRevert(
            abi.encodeWithSelector(AcademicCertification.NotAuthorizedIssuer.selector, stranger)
        );
        certContract.issueCertificate(
            hash1,
            student1,
            AcademicCertification.CertificateType.Diploma,
            "Master",
            0,
            URI_1
        );

        // 2. Registrado pero NO verificado
        vm.prank(universityA);
        certContract.registerIssuer(universityA, "Universidad A", "UNI-A", UNI_A_URI);

        vm.prank(universityA);
        vm.expectRevert(
            abi.encodeWithSelector(AcademicCertification.NotAuthorizedIssuer.selector, universityA)
        );
        certContract.issueCertificate(
            hash1,
            student1,
            AcademicCertification.CertificateType.Diploma,
            "Master",
            0,
            URI_1
        );

        // 3. Verificado pero Suspended
        vm.startPrank(admin);
        certContract.verifyIssuer(universityA);
        certContract.updateIssuerStatus(universityA, AcademicCertification.IssuerStatus.Suspended);
        vm.stopPrank();

        vm.prank(universityA);
        vm.expectRevert(
            abi.encodeWithSelector(AcademicCertification.NotAuthorizedIssuer.selector, universityA)
        );
        certContract.issueCertificate(
            hash1,
            student1,
            AcademicCertification.CertificateType.Diploma,
            "Master",
            0,
            URI_1
        );

        // 4. Verificado pero Revoked
        vm.prank(admin);
        certContract.updateIssuerStatus(universityA, AcademicCertification.IssuerStatus.Revoked);

        vm.prank(universityA);
        vm.expectRevert(
            abi.encodeWithSelector(AcademicCertification.NotAuthorizedIssuer.selector, universityA)
        );
        certContract.issueCertificate(
            hash1,
            student1,
            AcademicCertification.CertificateType.Diploma,
            "Master",
            0,
            URI_1
        );
    }

    function test_IssueCertificate_RevertsOnDuplicateHashEvenAcrossIssuers() public {
        _registerAndVerifyIssuer(universityA, "Universidad A", "UNI-A", UNI_A_URI);
        _registerAndVerifyIssuer(universityB, "Universidad B", "UNI-B", UNI_B_URI);

        vm.prank(universityA);
        certContract.issueCertificate(
            hash1,
            student1,
            AcademicCertification.CertificateType.Diploma,
            "Master",
            0,
            URI_1
        );

        // Mismo emisor intentando duplicar hash
        vm.prank(universityA);
        vm.expectRevert(
            abi.encodeWithSelector(AcademicCertification.DuplicateCertificateHash.selector, hash1)
        );
        certContract.issueCertificate(
            hash1,
            student2,
            AcademicCertification.CertificateType.Certificate,
            "Otro Programa",
            0,
            URI_2
        );

        // Otro emisor verificado intentando reutilizar el mismo hash
        vm.prank(universityB);
        vm.expectRevert(
            abi.encodeWithSelector(AcademicCertification.DuplicateCertificateHash.selector, hash1)
        );
        certContract.issueCertificate(
            hash1,
            student2,
            AcademicCertification.CertificateType.Certificate,
            "Otro Programa",
            0,
            URI_2
        );
    }

    function test_IssueCertificate_RevertsOnInvalidParameters() public {
        _registerAndVerifyIssuer(universityA, "Universidad A", "UNI-A", UNI_A_URI);

        // Hash cero
        vm.prank(universityA);
        vm.expectRevert(AcademicCertification.InvalidCertificateHash.selector);
        certContract.issueCertificate(
            bytes32(0),
            student1,
            AcademicCertification.CertificateType.Badge,
            "Curso",
            0,
            URI_1
        );

        // Beneficiario dirección cero
        vm.prank(universityA);
        vm.expectRevert(AcademicCertification.ZeroAddress.selector);
        certContract.issueCertificate(
            hash1,
            address(0),
            AcademicCertification.CertificateType.Badge,
            "Curso",
            0,
            URI_1
        );

        // programName vacío
        vm.prank(universityA);
        vm.expectRevert(
            abi.encodeWithSelector(AcademicCertification.EmptyString.selector, "programName")
        );
        certContract.issueCertificate(
            hash1,
            student1,
            AcademicCertification.CertificateType.Badge,
            "",
            0,
            URI_1
        );

        // metadataURI vacío
        vm.prank(universityA);
        vm.expectRevert(
            abi.encodeWithSelector(AcademicCertification.EmptyString.selector, "metadataURI")
        );
        certContract.issueCertificate(
            hash1,
            student1,
            AcademicCertification.CertificateType.Badge,
            "Curso",
            0,
            ""
        );

        // Fecha de expiración igual o anterior al timestamp actual
        uint256 pastExpiry = block.timestamp;
        vm.prank(universityA);
        vm.expectRevert(
            abi.encodeWithSelector(
                AcademicCertification.InvalidExpiryDate.selector,
                pastExpiry,
                block.timestamp
            )
        );
        certContract.issueCertificate(
            hash1,
            student1,
            AcademicCertification.CertificateType.Professional,
            "Certificacion Cloud",
            pastExpiry,
            URI_1
        );
    }

    // =========================================================================
    // 4. Emisión por Lotes (`batchIssueCertificates`)
    // =========================================================================

    function test_BatchIssueCertificates_Success() public {
        _registerAndVerifyIssuer(universityA, "Universidad A", "UNI-A", UNI_A_URI);

        AcademicCertification.BatchCertificateInput[]
            memory inputs = new AcademicCertification.BatchCertificateInput[](3);

        inputs[0] = AcademicCertification.BatchCertificateInput({
            certificateHash: hash1,
            recipient: student1,
            certificateType: AcademicCertification.CertificateType.Diploma,
            programName: "Grado en Informatica",
            expiryDate: 0,
            metadataURI: URI_1
        });
        inputs[1] = AcademicCertification.BatchCertificateInput({
            certificateHash: hash2,
            recipient: student2,
            certificateType: AcademicCertification.CertificateType.Professional,
            programName: "Auditor Smart Contracts",
            expiryDate: block.timestamp + 180 days,
            metadataURI: URI_2
        });
        inputs[2] = AcademicCertification.BatchCertificateInput({
            certificateHash: hash3,
            recipient: student1,
            certificateType: AcademicCertification.CertificateType.Badge,
            programName: "Especialista ZK",
            expiryDate: 0,
            metadataURI: URI_3
        });

        vm.prank(universityA);
        uint256[] memory ids = certContract.batchIssueCertificates(inputs);

        assertEq(ids.length, 3);
        assertEq(ids[0], 1);
        assertEq(ids[1], 2);
        assertEq(ids[2], 3);
        assertEq(certContract.totalCertificatesIssued(), 3);
        assertEq(certContract.getIssuer(universityA).totalIssued, 3);
        assertEq(certContract.getIssuerCertificates(universityA).length, 3);
        assertEq(certContract.getRecipientCertificates(student1).length, 2);
        assertEq(certContract.getRecipientCertificates(student2).length, 1);
    }

    function test_BatchIssueCertificates_RevertsOnEmptyBatch() public {
        _registerAndVerifyIssuer(universityA, "Universidad A", "UNI-A", UNI_A_URI);

        AcademicCertification.BatchCertificateInput[]
            memory emptyInputs = new AcademicCertification.BatchCertificateInput[](0);

        vm.prank(universityA);
        vm.expectRevert(AcademicCertification.EmptyBatch.selector);
        certContract.batchIssueCertificates(emptyInputs);
    }

    function test_BatchIssueCertificates_RevertsAtomicallyOnDuplicateHashInBatch() public {
        _registerAndVerifyIssuer(universityA, "Universidad A", "UNI-A", UNI_A_URI);

        AcademicCertification.BatchCertificateInput[]
            memory inputs = new AcademicCertification.BatchCertificateInput[](2);

        inputs[0] = AcademicCertification.BatchCertificateInput({
            certificateHash: hash1,
            recipient: student1,
            certificateType: AcademicCertification.CertificateType.Diploma,
            programName: "Programa 1",
            expiryDate: 0,
            metadataURI: URI_1
        });
        inputs[1] = AcademicCertification.BatchCertificateInput({
            certificateHash: hash1, // Duplicado dentro del mismo lote
            recipient: student2,
            certificateType: AcademicCertification.CertificateType.Diploma,
            programName: "Programa 2",
            expiryDate: 0,
            metadataURI: URI_2
        });

        vm.prank(universityA);
        vm.expectRevert(
            abi.encodeWithSelector(AcademicCertification.DuplicateCertificateHash.selector, hash1)
        );
        certContract.batchIssueCertificates(inputs);

        // Atomicidad garantizada: no se emitió ninguno
        assertEq(certContract.certificateCounter(), 0);
        assertFalse(certContract.certificateExists(hash1));
    }

    // =========================================================================
    // 5. Verificación y Expiración
    // =========================================================================

    function test_VerifyCertificate_ValidByHashAndById() public {
        _registerAndVerifyIssuer(universityA, "Universidad A", "UNI-A", UNI_A_URI);

        vm.prank(universityA);
        uint256 certId = certContract.issueCertificate(
            hash1,
            student1,
            AcademicCertification.CertificateType.Transcript,
            "Expediente Academico",
            0,
            URI_1
        );

        // Verificación por hash
        vm.expectEmit(true, true, true, true);
        emit AcademicCertification.CertificateVerified(certId, hash1, stranger, true, block.timestamp);

        vm.prank(stranger);
        (bool isValidByHash, AcademicCertification.Certificate memory certByHash) = certContract
            .verifyCertificate(hash1);

        assertTrue(isValidByHash);
        assertEq(certByHash.id, certId);
        assertEq(uint256(certByHash.status), uint256(AcademicCertification.CertificateStatus.Valid));

        // Verificación por ID
        vm.expectEmit(true, true, true, true);
        emit AcademicCertification.CertificateVerified(certId, hash1, student1, true, block.timestamp);

        vm.prank(student1);
        (bool isValidById, AcademicCertification.Certificate memory certById) = certContract
            .verifyCertificateById(certId);

        assertTrue(isValidById);
        assertEq(certById.certificateHash, hash1);
        assertEq(uint256(certById.status), uint256(AcademicCertification.CertificateStatus.Valid));
    }

    function test_VerifyCertificate_NonExistentReturnsFalseAndEmitsEvent() public {
        vm.expectEmit(true, true, true, true);
        emit AcademicCertification.CertificateVerified(0, hashUnknown, stranger, false, block.timestamp);

        vm.prank(stranger);
        (bool isValidHash, AcademicCertification.Certificate memory emptyByHash) = certContract
            .verifyCertificate(hashUnknown);
        assertFalse(isValidHash);
        assertEq(emptyByHash.id, 0);

        vm.expectEmit(true, true, true, true);
        emit AcademicCertification.CertificateVerified(999, bytes32(0), stranger, false, block.timestamp);

        vm.prank(stranger);
        (bool isValidId, AcademicCertification.Certificate memory emptyById) = certContract
            .verifyCertificateById(999);
        assertFalse(isValidId);
        assertEq(emptyById.id, 0);

        // Los getters estrictos sí revierten para evitar falsos positivos
        vm.expectRevert(
            abi.encodeWithSelector(AcademicCertification.CertificateNotFound.selector, 999)
        );
        certContract.getCertificate(999);

        vm.expectRevert(
            abi.encodeWithSelector(
                AcademicCertification.CertificateHashNotFound.selector,
                hashUnknown
            )
        );
        certContract.getCertificateByHash(hashUnknown);

        vm.expectRevert(AcademicCertification.InvalidCertificateHash.selector);
        certContract.verifyCertificate(bytes32(0));
    }

    function test_Expiration_LifecycleAndDynamicStatus() public {
        _registerAndVerifyIssuer(universityA, "Universidad A", "UNI-A", UNI_A_URI);
        uint256 expiryDate = block.timestamp + 30 days;

        vm.prank(universityA);
        uint256 certId = certContract.issueCertificate(
            hash1,
            student1,
            AcademicCertification.CertificateType.Professional,
            "Certificacion Seguridad EVM",
            expiryDate,
            URI_1
        );

        // Antes del vencimiento
        assertFalse(certContract.isCertificateExpired(certId));
        assertEq(
            uint256(certContract.getCertificate(certId).status),
            uint256(AcademicCertification.CertificateStatus.Valid)
        );

        // Exactamente en la fecha de expiración
        vm.warp(expiryDate);

        assertTrue(certContract.isCertificateExpired(certId));
        assertEq(
            uint256(certContract.getCertificate(certId).status),
            uint256(AcademicCertification.CertificateStatus.Expired)
        );
        assertEq(
            uint256(certContract.getCertificateByHash(hash1).status),
            uint256(AcademicCertification.CertificateStatus.Expired)
        );

        vm.expectEmit(true, true, true, true);
        emit AcademicCertification.CertificateVerified(certId, hash1, stranger, false, block.timestamp);

        vm.prank(stranger);
        (bool isValid, AcademicCertification.Certificate memory verifiedCert) = certContract
            .verifyCertificate(hash1);

        assertFalse(isValid);
        assertEq(
            uint256(verifiedCert.status),
            uint256(AcademicCertification.CertificateStatus.Expired)
        );

        // También falla por ID
        (bool isValidById, ) = certContract.verifyCertificateById(certId);
        assertFalse(isValidById);
    }

    function test_NoExpiration_WhenExpiryDateIsZero() public {
        _registerAndVerifyIssuer(universityA, "Universidad A", "UNI-A", UNI_A_URI);

        vm.prank(universityA);
        uint256 certId = certContract.issueCertificate(
            hash1,
            student1,
            AcademicCertification.CertificateType.Diploma,
            "Doctorado en Ciencias",
            0,
            URI_1
        );

        // Avanzar 100 años
        vm.warp(block.timestamp + 100 * 365 days);

        assertFalse(certContract.isCertificateExpired(certId));
        (bool isValid, AcademicCertification.Certificate memory cert) = certContract
            .verifyCertificateById(certId);
        assertTrue(isValid);
        assertEq(uint256(cert.status), uint256(AcademicCertification.CertificateStatus.Valid));
    }

    // =========================================================================
    // 6. Revocación con Motivo y Casos Edge
    // =========================================================================

    function test_RevokeCertificate_ById_Success() public {
        _registerAndVerifyIssuer(universityA, "Universidad A", "UNI-A", UNI_A_URI);

        vm.prank(universityA);
        uint256 certId = certContract.issueCertificate(
            hash1,
            student1,
            AcademicCertification.CertificateType.Diploma,
            "Master Blockchain",
            0,
            URI_1
        );

        string memory reason = "Error administrativo en calificacion final";

        vm.expectEmit(true, true, true, true);
        emit AcademicCertification.CertificateRevoked(
            certId,
            hash1,
            universityA,
            reason,
            block.timestamp
        );

        vm.prank(universityA);
        certContract.revokeCertificate(certId, reason);

        AcademicCertification.Certificate memory cert = certContract.getCertificate(certId);
        assertEq(uint256(cert.status), uint256(AcademicCertification.CertificateStatus.Revoked));

        AcademicCertification.Revocation memory rev = certContract.getRevocation(certId);
        assertEq(rev.certificateId, certId);
        assertEq(rev.certificateHash, hash1);
        assertEq(rev.revokedBy, universityA);
        assertEq(rev.reason, reason);
        assertEq(rev.revocationDate, block.timestamp);

        assertEq(certContract.totalCertificatesRevoked(), 1);
        assertEq(certContract.getIssuer(universityA).totalRevoked, 1);

        // Verificación debe retornar inválido
        (bool isValid, AcademicCertification.Certificate memory verified) = certContract
            .verifyCertificate(hash1);
        assertFalse(isValid);
        assertEq(
            uint256(verified.status),
            uint256(AcademicCertification.CertificateStatus.Revoked)
        );
    }

    function test_RevokeCertificateByHash_Success() public {
        _registerAndVerifyIssuer(universityA, "Universidad A", "UNI-A", UNI_A_URI);

        vm.prank(universityA);
        uint256 certId = certContract.issueCertificate(
            hash2,
            student2,
            AcademicCertification.CertificateType.Recognition,
            "Mencion Honorifica",
            0,
            URI_2
        );

        vm.prank(universityA);
        certContract.revokeCertificateByHash(hash2, "Plagio comprobado en memoria");

        AcademicCertification.Revocation memory rev = certContract.getRevocation(certId);
        assertEq(rev.reason, "Plagio comprobado en memoria");
        assertEq(rev.revokedBy, universityA);

        (bool isValid, ) = certContract.verifyCertificateById(certId);
        assertFalse(isValid);
    }

    function test_RevokeCertificate_RevertsOnDoubleRevocation() public {
        _registerAndVerifyIssuer(universityA, "Universidad A", "UNI-A", UNI_A_URI);

        vm.prank(universityA);
        uint256 certId = certContract.issueCertificate(
            hash1,
            student1,
            AcademicCertification.CertificateType.Diploma,
            "Master",
            0,
            URI_1
        );

        vm.prank(universityA);
        certContract.revokeCertificate(certId, "Motivo inicial");

        // Intentar revocar por segunda vez por ID
        vm.prank(universityA);
        vm.expectRevert(
            abi.encodeWithSelector(AcademicCertification.CertificateAlreadyRevoked.selector, certId)
        );
        certContract.revokeCertificate(certId, "Segundo intento");

        // Intentar revocar por segunda vez por hash
        vm.prank(universityA);
        vm.expectRevert(
            abi.encodeWithSelector(AcademicCertification.CertificateAlreadyRevoked.selector, certId)
        );
        certContract.revokeCertificateByHash(hash1, "Tercer intento");
    }

    function test_RevokeCertificate_RevertsWhenCalledByDifferentIssuerOrSuspendedIssuer() public {
        _registerAndVerifyIssuer(universityA, "Universidad A", "UNI-A", UNI_A_URI);
        _registerAndVerifyIssuer(universityB, "Universidad B", "UNI-B", UNI_B_URI);

        vm.prank(universityA);
        uint256 certId = certContract.issueCertificate(
            hash1,
            student1,
            AcademicCertification.CertificateType.Diploma,
            "Master A",
            0,
            URI_1
        );

        // Otra universidad verificada no puede revocar certificados de Universidad A
        vm.prank(universityB);
        vm.expectRevert(
            abi.encodeWithSelector(
                AcademicCertification.UnauthorizedCertificateRevoker.selector,
                universityB,
                universityA
            )
        );
        certContract.revokeCertificate(certId, "Intento cruzado");

        // Admin tampoco puede revocar si no es emisor autorizado de ese certificado
        vm.prank(admin);
        vm.expectRevert(
            abi.encodeWithSelector(AcademicCertification.NotAuthorizedIssuer.selector, admin)
        );
        certContract.revokeCertificate(certId, "Admin no es emisor");

        // Emisor original suspendido no puede revocar mientras esté suspendido
        vm.prank(admin);
        certContract.updateIssuerStatus(universityA, AcademicCertification.IssuerStatus.Suspended);

        vm.prank(universityA);
        vm.expectRevert(
            abi.encodeWithSelector(AcademicCertification.NotAuthorizedIssuer.selector, universityA)
        );
        certContract.revokeCertificate(certId, "Suspendido");
    }

    function test_RevokeCertificate_RevertsOnInvalidInputsAndNotFound() public {
        _registerAndVerifyIssuer(universityA, "Universidad A", "UNI-A", UNI_A_URI);

        vm.prank(universityA);
        uint256 certId = certContract.issueCertificate(
            hash1,
            student1,
            AcademicCertification.CertificateType.Certificate,
            "Curso",
            0,
            URI_1
        );

        // Motivo vacío
        vm.prank(universityA);
        vm.expectRevert(abi.encodeWithSelector(AcademicCertification.EmptyString.selector, "reason"));
        certContract.revokeCertificate(certId, "");

        // ID inexistente
        vm.prank(universityA);
        vm.expectRevert(
            abi.encodeWithSelector(AcademicCertification.CertificateNotFound.selector, 777)
        );
        certContract.revokeCertificate(777, "No existe");

        // Hash cero
        vm.prank(universityA);
        vm.expectRevert(AcademicCertification.InvalidCertificateHash.selector);
        certContract.revokeCertificateByHash(bytes32(0), "Hash invalido");

        // Hash inexistente
        vm.prank(universityA);
        vm.expectRevert(
            abi.encodeWithSelector(
                AcademicCertification.CertificateHashNotFound.selector,
                hashUnknown
            )
        );
        certContract.revokeCertificateByHash(hashUnknown, "Hash desconocido");

        // Consultar revocación de certificado aún válido o inexistente
        vm.expectRevert(
            abi.encodeWithSelector(AcademicCertification.CertificateNotRevoked.selector, certId)
        );
        certContract.getRevocation(certId);

        vm.expectRevert(
            abi.encodeWithSelector(AcademicCertification.CertificateNotFound.selector, 777)
        );
        certContract.getRevocation(777);
    }

    function test_RevocationTakesPrecedenceOverExpiration() public {
        _registerAndVerifyIssuer(universityA, "Universidad A", "UNI-A", UNI_A_URI);
        uint256 expiryDate = block.timestamp + 10 days;

        vm.prank(universityA);
        uint256 certId = certContract.issueCertificate(
            hash1,
            student1,
            AcademicCertification.CertificateType.Professional,
            "Licencia Profesional",
            expiryDate,
            URI_1
        );

        // Expira el certificado
        vm.warp(expiryDate + 1 days);
        assertEq(
            uint256(certContract.getCertificate(certId).status),
            uint256(AcademicCertification.CertificateStatus.Expired)
        );

        // Posteriormente se descubre fraude y se revoca formalmente
        vm.prank(universityA);
        certContract.revokeCertificate(certId, "Credencial fraudulenta detectada en auditoria");

        assertEq(
            uint256(certContract.getCertificate(certId).status),
            uint256(AcademicCertification.CertificateStatus.Revoked)
        );
        (bool isValid, AcademicCertification.Certificate memory cert) = certContract
            .verifyCertificate(hash1);
        assertFalse(isValid);
        assertEq(uint256(cert.status), uint256(AcademicCertification.CertificateStatus.Revoked));
    }

    // =========================================================================
    // 7. Consultas, Flujo End-to-End y Fuzzing
    // =========================================================================

    function test_Queries_ZeroAddressRevertsAndSuspendedIssuerKeepsHistoryValid() public {
        vm.expectRevert(AcademicCertification.ZeroAddress.selector);
        certContract.getRecipientCertificates(address(0));

        vm.expectRevert(AcademicCertification.ZeroAddress.selector);
        certContract.getRecipient(address(0));

        vm.expectRevert(AcademicCertification.ZeroAddress.selector);
        certContract.getIssuerCertificates(address(0));

        _registerAndVerifyIssuer(universityA, "Universidad A", "UNI-A", UNI_A_URI);

        vm.prank(universityA);
        uint256 certId = certContract.issueCertificate(
            hash1,
            student1,
            AcademicCertification.CertificateType.Diploma,
            "Ingenieria",
            0,
            URI_1
        );

        // Suspender al emisor no invalida certificados legítimos ya expedidos
        vm.prank(admin);
        certContract.updateIssuerStatus(universityA, AcademicCertification.IssuerStatus.Suspended);

        (bool isValid, ) = certContract.verifyCertificateById(certId);
        assertTrue(isValid);
    }

    function test_EndToEndFlow() public {
        // 1. Registro y verificación de dos universidades
        _registerAndVerifyIssuer(universityA, "Universidad Complutense", "ES-UCM", UNI_A_URI);
        _registerAndVerifyIssuer(universityB, "Instituto Tecnologico", "ES-ITB", UNI_B_URI);

        // 2. Emisión individual sin expiración y con expiración
        vm.prank(universityA);
        uint256 diplomaId = certContract.issueCertificate(
            hash1,
            student1,
            AcademicCertification.CertificateType.Diploma,
            "Master Oficial en Web3",
            0,
            URI_1
        );

        vm.prank(universityB);
        uint256 proId = certContract.issueCertificate(
            hash2,
            student1,
            AcademicCertification.CertificateType.Professional,
            "Certificacion Auditoria Solidity",
            block.timestamp + 60 days,
            URI_2
        );

        // 3. El estudiante acumula certificados de múltiples emisores
        uint256[] memory studentCerts = certContract.getRecipientCertificates(student1);
        assertEq(studentCerts.length, 2);
        assertEq(studentCerts[0], diplomaId);
        assertEq(studentCerts[1], proId);

        // 4. Ambos verifican como válidos inicialmente
        (bool valid1, ) = certContract.verifyCertificate(hash1);
        (bool valid2, ) = certContract.verifyCertificate(hash2);
        assertTrue(valid1);
        assertTrue(valid2);

        // 5. Pasan 60 días: proId expira, diplomaId sigue vigente
        vm.warp(block.timestamp + 60 days);
        (valid1, ) = certContract.verifyCertificateById(diplomaId);
        (valid2, ) = certContract.verifyCertificateById(proId);
        assertTrue(valid1);
        assertFalse(valid2);

        // 6. Universidad A revoca el diploma con motivo
        vm.prank(universityA);
        certContract.revokeCertificateByHash(hash1, "Reemision por correccion de nombre");

        (valid1, ) = certContract.verifyCertificate(hash1);
        assertFalse(valid1);
        assertEq(
            certContract.getRevocation(diplomaId).reason,
            "Reemision por correccion de nombre"
        );
    }

    function testFuzz_IssueAndVerifyCertificate(
        bytes32 certHash,
        address recipient,
        uint256 validityDuration
    ) public {
        vm.assume(certHash != bytes32(0));
        vm.assume(recipient != address(0));
        validityDuration = bound(validityDuration, 1 days, 3650 days);

        _registerAndVerifyIssuer(universityA, "Universidad Fuzz", "FUZZ-01", UNI_A_URI);
        uint256 expiryDate = block.timestamp + validityDuration;

        vm.prank(universityA);
        uint256 certId = certContract.issueCertificate(
            certHash,
            recipient,
            AcademicCertification.CertificateType.Certificate,
            "Programa Fuzzing",
            expiryDate,
            URI_1
        );

        (bool validNow, AcademicCertification.Certificate memory certNow) = certContract
            .verifyCertificate(certHash);
        assertTrue(validNow);
        assertEq(certNow.id, certId);
        assertEq(certNow.recipient, recipient);

        vm.warp(expiryDate);
        (bool validAfterExpiry, AcademicCertification.Certificate memory certExpired) = certContract
            .verifyCertificateById(certId);
        assertFalse(validAfterExpiry);
        assertEq(
            uint256(certExpired.status),
            uint256(AcademicCertification.CertificateStatus.Expired)
        );
    }
}
