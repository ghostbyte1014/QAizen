/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { AuthVerifyResult } from '@shared/types';

const execFileAsync = promisify(execFile);

export interface WindowsAuthAvailability {
  supported: boolean;
  windowsHelloAvailable: boolean;
  availabilityLabel: string;
}

export interface AuthProvider {
  checkAvailability(): Promise<WindowsAuthAvailability>;
  verify(reason: string): Promise<AuthVerifyResult>;
}

function encodePowerShell(script: string): string {
  return Buffer.from(script, 'utf16le').toString('base64');
}

async function runPowerShell(script: string, timeoutMs = 120_000): Promise<string> {
  const encoded = encodePowerShell(script);
  const { stdout } = await execFileAsync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-EncodedCommand', encoded],
    {
      windowsHide: true,
      timeout: timeoutMs,
      maxBuffer: 1024 * 1024,
    },
  );
  return stdout.trim();
}

const CHECK_AVAILABILITY_SCRIPT = `
$ErrorActionPreference = 'Stop'
try {
  [void][Windows.Security.Credentials.UI.UserConsentVerifier, Windows.Security.Credentials.UI, ContentType=WindowsRuntime]
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1'
  })[0]
  $op = [Windows.Security.Credentials.UI.UserConsentVerifier]::CheckAvailabilityAsync()
  $task = $asTaskGeneric.MakeGenericMethod([Windows.Security.Credentials.UI.UserConsentVerifierAvailability]).Invoke($null, @($op))
  $task.Wait()
  Write-Output $task.Result.ToString()
} catch {
  Write-Output "Error:$($_.Exception.Message)"
}
`;

function buildHelloVerifyScript(reason: string): string {
  // Embed reason safely as UTF-8 base64 so no characters can ever break PowerShell syntax
  const reasonB64 = Buffer.from(reason, 'utf8').toString('base64');
  return `
$ErrorActionPreference = 'Stop'
try {
  $reason = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('${reasonB64}'))
  [void][Windows.Security.Credentials.UI.UserConsentVerifier, Windows.Security.Credentials.UI, ContentType=WindowsRuntime]
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1'
  })[0]
  $op = [Windows.Security.Credentials.UI.UserConsentVerifier]::RequestVerificationAsync($reason)
  $task = $asTaskGeneric.MakeGenericMethod([Windows.Security.Credentials.UI.UserConsentVerificationResult]).Invoke($null, @($op))
  $task.Wait()
  Write-Output $task.Result.ToString()
} catch {
  Write-Output "Error:$($_.Exception.Message)"
}
`;
}

function buildWindowsPasswordPromptScript(reason: string): string {
  const reasonB64 = Buffer.from(reason, 'utf8').toString('base64');
  return `
$ErrorActionPreference = 'Stop'
$code = @"
using System;
using System.Runtime.InteropServices;
using System.Text;

public static class QAizenWinCred {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public struct CREDUI_INFO {
    public int cbSize;
    public IntPtr hwndParent;
    public string pszMessageText;
    public string pszCaptionText;
    public IntPtr hbmBanner;
  }

  [DllImport("credui.dll", CharSet = CharSet.Unicode)]
  public static extern uint CredUIPromptForWindowsCredentials(
    ref CREDUI_INFO pUiInfo,
    uint dwAuthError,
    ref uint pulAuthPackage,
    IntPtr pvInAuthBuffer,
    uint ulInAuthBufferSize,
    out IntPtr ppvOutAuthBuffer,
    out uint pulOutAuthBufferSize,
    ref bool pfSave,
    uint dwFlags
  );

  [DllImport("credui.dll", CharSet = CharSet.Unicode)]
  public static extern bool CredUnPackAuthenticationBuffer(
    uint dwFlags,
    IntPtr pAuthBuffer,
    uint cbAuthBuffer,
    StringBuilder pszUserName,
    ref int pcchMaxUserName,
    StringBuilder pszDomainName,
    ref int pcchMaxDomainName,
    StringBuilder pszPassword,
    ref int pcchMaxPassword
  );

  [DllImport("ole32.dll")]
  public static extern void CoTaskMemFree(IntPtr pv);

  [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  public static extern bool LogonUser(
    string lpszUsername,
    string lpszDomain,
    string lpszPassword,
    int dwLogonType,
    int dwLogonProvider,
    out IntPtr phToken
  );

  [DllImport("kernel32.dll")]
  public static extern bool CloseHandle(IntPtr handle);

  public static string PromptAndValidate(string caption, string message, string currentUser) {
    CREDUI_INFO info = new CREDUI_INFO();
    info.cbSize = Marshal.SizeOf(typeof(CREDUI_INFO));
    info.hwndParent = IntPtr.Zero;
    info.pszCaptionText = caption;
    info.pszMessageText = message;
    info.hbmBanner = IntPtr.Zero;

    uint authPackage = 0;
    IntPtr outBuf = IntPtr.Zero;
    uint outSize = 0;
    bool save = false;
    // CREDUIWIN_GENERIC (0x1) | CREDUIWIN_ENUMERATE_CURRENT_USER (0x200)
    uint flags = 0x1 | 0x200;

    uint res = CredUIPromptForWindowsCredentials(
      ref info, 0, ref authPackage, IntPtr.Zero, 0,
      out outBuf, out outSize, ref save, flags
    );

    if (res == 1223) return "Canceled";
    if (res != 0) return "Error:" + res;

    try {
      int uLen = 512, dLen = 512, pLen = 512;
      var user = new StringBuilder(uLen);
      var domain = new StringBuilder(dLen);
      var pass = new StringBuilder(pLen);

      bool unpacked = CredUnPackAuthenticationBuffer(
        0, outBuf, outSize, user, ref uLen, domain, ref dLen, pass, ref pLen
      );
      if (!unpacked) return "Error:UnpackFailed";

      string rawUser = user.ToString();
      string rawDomain = domain.ToString();
      string password = pass.ToString();

      if (string.IsNullOrEmpty(rawUser)) {
        rawUser = currentUser;
      }
      if (rawUser.Contains("\\\\")) {
        var parts = rawUser.Split(new[] { '\\\\' }, 2);
        rawDomain = parts[0];
        rawUser = parts[1];
      }
      if (string.IsNullOrEmpty(rawDomain)) {
        rawDomain = ".";
      }

      IntPtr token = IntPtr.Zero;
      // Try Interactive (2), then Network (3)
      bool ok = LogonUser(rawUser, rawDomain, password, 2, 0, out token);
      if (!ok) {
        ok = LogonUser(rawUser, rawDomain, password, 3, 0, out token);
      }
      if (token != IntPtr.Zero) CloseHandle(token);
      return ok ? "Verified" : "InvalidCredentials";
    } finally {
      if (outBuf != IntPtr.Zero) CoTaskMemFree(outBuf);
    }
  }
}
"@
Add-Type -TypeDefinition $code -Language CSharp
$reason = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('${reasonB64}'))
Write-Output ([QAizenWinCred]::PromptAndValidate("Windows Security — QAizen", $reason, $env:USERNAME))
`;
}

export class WindowsSecurityAuthProvider implements AuthProvider {
  async checkAvailability(): Promise<WindowsAuthAvailability> {
    if (process.platform !== 'win32') {
      return {
        supported: false,
        windowsHelloAvailable: false,
        availabilityLabel: 'Windows Security is only available on Windows',
      };
    }

    try {
      const output = await runPowerShell(CHECK_AVAILABILITY_SCRIPT, 15_000);
      if (output === 'Available') {
        return {
          supported: true,
          windowsHelloAvailable: true,
          availabilityLabel: 'Windows Hello (Fingerprint / PIN / Password) available',
        };
      }
      if (output === 'DeviceNotPresent' || output === 'NotConfiguredForUser') {
        return {
          supported: true,
          windowsHelloAvailable: false,
          availabilityLabel: 'Windows Account Password verification available',
        };
      }
      if (output === 'DisabledByPolicy') {
        return {
          supported: true,
          windowsHelloAvailable: false,
          availabilityLabel: 'Windows Hello disabled by policy; Windows Password fallback ready',
        };
      }
      return {
        supported: true,
        windowsHelloAvailable: false,
        availabilityLabel: `Windows Security fallback ready (${output || 'Standard'})`,
      };
    } catch {
      return {
        supported: true,
        windowsHelloAvailable: false,
        availabilityLabel: 'Windows Account Password verification available',
      };
    }
  }

  async verify(reason: string): Promise<AuthVerifyResult> {
    if (process.platform !== 'win32') {
      return {
        verified: false,
        method: 'unavailable',
        code: 'unavailable',
        message: 'Windows Security authentication is only supported on Windows.',
      };
    }

    try {
      const availability = await this.checkAvailability();
      if (availability.windowsHelloAvailable) {
        const result = await runPowerShell(buildHelloVerifyScript(reason));
        switch (result) {
          case 'Verified':
            return {
              verified: true,
              method: 'windows_hello',
              code: 'verified',
              message: 'Identity verified via Windows Security.',
            };
          case 'Canceled':
            return {
              verified: false,
              method: 'windows_hello',
              code: 'canceled',
              message: 'Windows Security prompt was cancelled.',
            };
          case 'RetriesExhausted':
            return {
              verified: false,
              method: 'windows_hello',
              code: 'retries_exhausted',
              message: 'Too many failed verification attempts. Try again.',
            };
          case 'DeviceNotPresent':
          case 'NotConfiguredForUser':
          case 'DisabledByPolicy':
            // Fall through to Windows Account Password prompt
            break;
          default:
            if (result.startsWith('Error:')) {
              // Fall back to Windows credential prompt
              break;
            }
            return {
              verified: false,
              method: 'windows_hello',
              code: 'error',
              message: `Verification did not complete (${result || 'Unknown'}).`,
            };
        }
      }

      // Fallback: Windows Account Password via CredUI + LogonUser
      const fallback = await runPowerShell(buildWindowsPasswordPromptScript(reason));
      if (fallback === 'Verified') {
        return {
          verified: true,
          method: 'windows_password',
          code: 'verified',
          message: 'Windows account password verified.',
        };
      }
      if (fallback === 'Canceled') {
        return {
          verified: false,
          method: 'windows_password',
          code: 'canceled',
          message: 'Windows Security prompt was cancelled.',
        };
      }
      if (fallback === 'InvalidCredentials') {
        return {
          verified: false,
          method: 'windows_password',
          code: 'invalid_credentials',
          message: 'Incorrect Windows password. Please try again.',
        };
      }
      return {
        verified: false,
        method: 'windows_password',
        code: 'error',
        message: `Windows Security verification failed (${fallback || 'Unknown error'}).`,
      };
    } catch (err) {
      return {
        verified: false,
        method: 'windows_hello',
        code: 'error',
        message: err instanceof Error ? err.message : 'Unable to launch Windows Security prompt.',
      };
    }
  }
}
