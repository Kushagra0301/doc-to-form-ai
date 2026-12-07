using Npgsql;

namespace DocToForm.Api.Data;

public static class ConnectionString
{
    // Neon and most hosts hand out a URL (postgresql://user:password@host/db?sslmode=require),
    // while Npgsql wants "Host=...;Database=...". Accept both, so the URL can be pasted as it is.
    public static string ToNpgsql(string value)
    {
        value = value.Trim();
        if (!value.StartsWith("postgres://", StringComparison.OrdinalIgnoreCase) &&
            !value.StartsWith("postgresql://", StringComparison.OrdinalIgnoreCase))
            return value;

        var uri = new Uri(value);
        var user = uri.UserInfo.Split(':', 2);
        var b = new NpgsqlConnectionStringBuilder
        {
            Host = uri.Host,
            Port = uri.IsDefaultPort || uri.Port <= 0 ? 5432 : uri.Port,
            Database = Uri.UnescapeDataString(uri.AbsolutePath.TrimStart('/')),
            Username = Uri.UnescapeDataString(user[0]),
            Password = user.Length > 1 ? Uri.UnescapeDataString(user[1]) : null
        };

        foreach (var pair in uri.Query.TrimStart('?').Split('&', StringSplitOptions.RemoveEmptyEntries))
        {
            var kv = pair.Split('=', 2);
            var key = Uri.UnescapeDataString(kv[0]).ToLowerInvariant();
            var val = kv.Length > 1 ? Uri.UnescapeDataString(kv[1]).Replace("-", "") : "";
            if (key == "sslmode" && Enum.TryParse<SslMode>(val, ignoreCase: true, out var ssl)) b.SslMode = ssl;
            if (key == "channel_binding" && Enum.TryParse<ChannelBinding>(val, ignoreCase: true, out var cb)) b.ChannelBinding = cb;
        }
        return b.ConnectionString;
    }
}
