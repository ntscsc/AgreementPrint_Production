# Rootless LibreOffice initialization fix

Inspected the actual official Debian Bookworm `libreoffice-common`, `libreoffice-core-nogui`, and `ure` 7.4.7-1+deb12u14 packages and their control scripts. No maintainer script was executed.

Confirmed gaps: `libreoffice-common.postinst` normally uses `ucf` to install shipped `share/.registry` defaults into `/etc/libreoffice/registry`. Raw extraction does not do this. `share/registry` points to `/etc/libreoffice/registry`, and `fundamentalrc` also contains absolute `file:///etc/libreoffice/registry` configuration layers. The previous relocation omitted that URL. UNO type/service registries and their ORIGIN-relative bindings are shipped in the packages and should be retained, not replaced by guessed/generated empty registries.

Changes:

- `backend/scripts/initialize-rootless-office.sh`: privately copies shipped configuration defaults without overwriting existing configuration, creates private extension-cache destinations, rebases package symlinks, relocates bootstrap file URLs including `/etc` and `/var`, and checks required rc/RDB/main.xcd files. Keeps packaged `UNO_TYPES`, `UNO_SERVICES`, and bootstrap profile semantics. Initialization is idempotent.
- `backend/scripts/provision-renderer.sh`: invokes this initialization, excludes LibreOffice-owned libraries from the flattened generic directory, fails explicitly on conflicting generic library contents, gives the program directory library priority, and supplies a private `URE_BOOTSTRAP`. On build failure, runs focused diagnostics while preserving the failure status.
- `backend/scripts/diagnose-rootless-office.sh`: prints bootstrap paths, missing registries, broken private configuration/library symlinks, and relevant/unresolved dependencies for the executable and core UNO/Writer libraries.

The version command, real synthetic Writer PDF export, font validation and startup renderer check remain mandatory. Liberation Serif and Noto Sans Tamil provisioning is unchanged. Existing Render build/start commands are unchanged. No application logic, templates, frontend, database, authentication or payment changes were made.

Verification: Bash syntax checks passed. A focused Ubuntu WSL run against actual extracted Debian package contents passed private registry-default creation, registry/cache symlink relocation, absolute configuration URL relocation, unchanged UNO bindings, repeat initialization without rc changes, and intentional missing-registry rejection. Diagnostics identified the deliberately missing RDB and unresolved libraries in that deliberately incomplete three-package fixture. Evidence: ignored `.verify/uno-init/inspection.txt` and `diagnostics-negative.txt`.

Remaining unverified behavior: this fixture was not the full 185-package Render runtime, so neither successful LibreOffice startup nor PDF export on Render is claimed. The next Render build must pass both retained executable/export checks; errors now include bootstrap/registry/library details instead of only DeploymentException. The identified configuration defects are confirmed, but cannot be asserted to be the sole cause of the remote exception without that run. No deployment, commit or push was performed.
