// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {AcademicCertification} from "../src/AcademicCertification.sol";

/**
 * @title DeployAcademicCertification
 * @notice Script de despliegue con Foundry para `AcademicCertification`, compatible con Anvil local
 *         y testnets EVM (Ethereum Sepolia, Polygon Amoy u otras redes compatibles).
 * @dev Nunca almacena claves privadas en código. Si la variable de entorno `PRIVATE_KEY` está definida
 *      (en formato hexadecimal con prefijo `0x`), la utiliza para firmar; en caso contrario, delega en el
 *      signer provisto por la CLI de Foundry (`--account`, `--private-key` o cuenta por defecto de Anvil).
 *
 * Ejemplos de ejecución desde `/sc`:
 * - Anvil local:
 *   `forge script script/Deploy.s.sol:DeployAcademicCertification --rpc-url http://127.0.0.1:8545 --broadcast`
 * - Sepolia / Polygon Amoy (con `PRIVATE_KEY` en entorno o `--account`):
 *   `forge script script/Deploy.s.sol:DeployAcademicCertification --rpc-url $SEPOLIA_RPC_URL --broadcast --verify`
 */
contract DeployAcademicCertification is Script {
    /// @notice Identificador de cadena para red local Anvil.
    uint256 internal constant CHAIN_ID_ANVIL = 31337;

    /// @notice Identificador de cadena para Ethereum Sepolia Testnet.
    uint256 internal constant CHAIN_ID_SEPOLIA = 11155111;

    /// @notice Identificador de cadena para Polygon Amoy Testnet.
    uint256 internal constant CHAIN_ID_POLYGON_AMOY = 80002;

    /**
     * @notice Ejecuta el despliegue de `AcademicCertification` en la red configurada.
     * @return certification Instancia desplegada del contrato `AcademicCertification`.
     */
    function run() external returns (AcademicCertification certification) {
        string memory privateKeyRaw = vm.envOr("PRIVATE_KEY", string(""));

        if (bytes(privateKeyRaw).length > 0) {
            uint256 deployerPrivateKey = vm.parseUint(privateKeyRaw);
            vm.startBroadcast(deployerPrivateKey);
        } else {
            vm.startBroadcast();
        }

        certification = new AcademicCertification();

        vm.stopBroadcast();

        console2.log("=== Despliegue AcademicCertification ===");
        console2.log("Red:", _networkName(block.chainid));
        console2.log("Chain ID:", block.chainid);
        console2.log("Contrato:", address(certification));
        console2.log("Admin inicial:", certification.admin());
    }

    /**
     * @notice Devuelve una etiqueta legible para el `chainId` actual.
     * @param chainId Identificador EVM de la red.
     * @return name Nombre descriptivo de la red.
     */
    function _networkName(uint256 chainId) internal pure returns (string memory name) {
        if (chainId == CHAIN_ID_ANVIL) {
            return "Anvil Local";
        }
        if (chainId == CHAIN_ID_SEPOLIA) {
            return "Ethereum Sepolia";
        }
        if (chainId == CHAIN_ID_POLYGON_AMOY) {
            return "Polygon Amoy";
        }
        return "Custom EVM Network";
    }
}
