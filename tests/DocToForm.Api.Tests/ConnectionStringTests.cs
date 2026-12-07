using DocToForm.Api.Data;
using Npgsql;

namespace DocToForm.Api.Tests;

public class ConnectionStringTests
{
    [Fact]
    public void A_neon_url_becomes_an_npgsql_connection_string()
    {
        var url = "postgresql://app_user:p%40ss:word@ep-cool-1234.ap-southeast-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require";

        var b = new NpgsqlConnectionStringBuilder(ConnectionString.ToNpgsql(url));

        Assert.Equal("ep-cool-1234.ap-southeast-1.aws.neon.tech", b.Host);
        Assert.Equal(5432, b.Port);
        Assert.Equal("neondb", b.Database);
        Assert.Equal("app_user", b.Username);
        Assert.Equal("p@ss:word", b.Password);
        Assert.Equal(SslMode.Require, b.SslMode);
        Assert.Equal(ChannelBinding.Require, b.ChannelBinding);
    }

    [Fact]
    public void A_port_in_the_url_is_kept()
    {
        var b = new NpgsqlConnectionStringBuilder(ConnectionString.ToNpgsql("postgres://u:p@localhost:6543/db"));
        Assert.Equal(6543, b.Port);
    }

    [Fact]
    public void An_npgsql_connection_string_is_left_as_it_is()
    {
        const string cs = "Host=db;Port=5432;Database=doctoform;Username=doctoform;Password=doctoform";
        Assert.Equal(cs, ConnectionString.ToNpgsql(cs));
    }
}
