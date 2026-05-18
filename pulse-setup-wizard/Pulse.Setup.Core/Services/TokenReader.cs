using System.Reflection;

namespace Pulse.Setup.Core.Services;

/// <summary>
/// T2.2 — Reads the provision token that was embedded into the wizard binary
/// at build time by the backend's installer-generation endpoint.
///
/// The token is never visible to the user and never written to disk.
/// </summary>
public static class TokenReader
{
    private const string ResourceName = "pulse_token.txt";

    /// <summary>
    /// Reads the provision token. Checks:
    /// 1. Command line arguments (--token "XYZ")
    /// 2. Embedded resources (pulse_token.txt)
    /// </summary>
    /// <summary>
    /// Reads the provision token. Checks:
    /// 1. Command line arguments (--token "XYZ")
    /// 2. Sidecar text file (pulse_token.txt)
    /// 3. Embedded resources (pulse_token.txt)
    /// </summary>
    public static string? ReadEmbeddedToken()
    {
        // 1. Check command line (for local dev testing)
        var args = Environment.GetCommandLineArgs();
        for (int i = 0; i < args.Length - 1; i++)
        {
            if (args[i].Equals("--token", StringComparison.OrdinalIgnoreCase))
                return args[i + 1].Trim();
        }

        // 2. Check sidecar file in the same directory as the executable
        try
        {
            var baseDir = AppContext.BaseDirectory;
            var sidecar = System.IO.Path.Combine(baseDir, "pulse_token.txt");
            if (System.IO.File.Exists(sidecar))
            {
                var token = System.IO.File.ReadAllText(sidecar).Trim();
                if (!string.IsNullOrWhiteSpace(token)) return token;
            }
        }
        catch { /* fallback to resource */ }

        // 3. Check embedded resource
        foreach (var asm in new[] { Assembly.GetEntryAssembly(), Assembly.GetExecutingAssembly() })
        {
            if (asm is null) continue;
            var token = ReadFromAssembly(asm);
            if (!string.IsNullOrWhiteSpace(token)) return token.Trim();
        }
        return null;
    }

    /// <summary>
    /// Reads the server URL. Checks:
    /// 1. Command line arguments (--server "URL")
    /// 2. Sidecar text file (pulse_server.txt)
    /// </summary>
    public static string? ReadServerUrl()
    {
        // 1. Check command line (for local dev testing)
        var args = Environment.GetCommandLineArgs();
        for (int i = 0; i < args.Length - 1; i++)
        {
            if (args[i].Equals("--server", StringComparison.OrdinalIgnoreCase))
                return args[i + 1].Trim();
        }

        // 2. Check sidecar file in the same directory as the executable
        try
        {
            var baseDir = AppContext.BaseDirectory;
            var sidecar = System.IO.Path.Combine(baseDir, "pulse_server.txt");
            if (System.IO.File.Exists(sidecar))
            {
                var server = System.IO.File.ReadAllText(sidecar).Trim();
                if (!string.IsNullOrWhiteSpace(server)) return server;
            }
        }
        catch { }

        return null;
    }

    private static string? ReadFromAssembly(Assembly asm)
    {
        // Logical name set in .csproj: <LogicalName>pulse_token.txt</LogicalName>
        using var stream = asm.GetManifestResourceStream(ResourceName);
        if (stream is null) return null;
        using var reader = new StreamReader(stream);
        return reader.ReadToEnd();
    }
}
