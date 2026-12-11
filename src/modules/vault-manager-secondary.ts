import type { VaultEntry, VaultManagerHost } from "./vault-manager-types.js";
import Vault = require("./vault");

const wireVaultConflict = (
  manager: VaultManagerHost,
  vault: Vault | null
): void => {
  if (!vault) {
    return;
  }
  vault.setConflictNotifier((payload) => {
    if (manager._conflictNotifier) {
      manager._conflictNotifier({
        ...payload,
        vaultId: vault.getVaultId(),
      });
    }
  });
};

/**
 * Opens a registered secondary Vault with its stored key and registers it on the manager.
 * Returns null when its files are absent. The configured instance identity must match; a
 * missing identity is recorded on the entry and reported so the caller can persist it.
 * A Vault that fails any check is sealed.
 */
const openSecondaryVault = async (
  manager: VaultManagerHost,
  vaultEntry: VaultEntry
): Promise<{ identityRecorded: boolean; vault: Vault } | null> => {
  const vault = new Vault(vaultEntry.path, { vaultId: vaultEntry.id });
  if (!vault.exists()) {
    return null;
  }
  const keyBuffer = Buffer.from(vaultEntry.encryptionKey, "hex");
  try {
    await vault.unlockWithKey(keyBuffer);
    const instanceId = vault.getVaultInstanceId();
    if (
      vaultEntry.vaultInstanceId &&
      vaultEntry.vaultInstanceId !== instanceId
    ) {
      const error = new Error("Vault identity does not match configuration");
      error.code = "VAULT_IDENTITY_MISMATCH";
      throw error;
    }
    const identityRecorded = !vaultEntry.vaultInstanceId;
    if (identityRecorded) {
      vaultEntry.vaultInstanceId = instanceId;
    }
    vault.setVaultId(vaultEntry.id);
    wireVaultConflict(manager, vault);
    manager.vaults.set(vaultEntry.id, vault);
    return { identityRecorded, vault };
  } catch (error) {
    if (!vault.isLocked) {
      vault.seal();
    }
    throw error;
  } finally {
    keyBuffer.fill(0);
  }
};

export { openSecondaryVault, wireVaultConflict };
