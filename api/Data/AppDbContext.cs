using DocToForm.Api.Domain;
using Microsoft.EntityFrameworkCore;

namespace DocToForm.Api.Data;

public sealed class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options)
{
    public DbSet<DocumentEntity> Documents => Set<DocumentEntity>();
    public DbSet<FormEntity> Forms => Set<FormEntity>();
    public DbSet<FormSubmission> Submissions => Set<FormSubmission>();
    public DbSet<FormShare> Shares => Set<FormShare>();
    public DbSet<AuditEvent> Audit => Set<AuditEvent>();

    protected override void OnModelCreating(ModelBuilder b)
    {
        b.Entity<DocumentEntity>(e =>
        {
            e.ToTable("documents");
            e.Property(x => x.FileName).HasMaxLength(255);
            e.Property(x => x.ContentType).HasMaxLength(150);
            e.Property(x => x.ExtractedJson).HasColumnType("jsonb");
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(20);
            e.HasIndex(x => x.UploadedAt);
            e.Property(x => x.OwnerId).HasMaxLength(64);
            e.Property(x => x.OwnerEmail).HasMaxLength(320);
            e.HasIndex(x => x.OwnerId);
        });

        b.Entity<FormEntity>(e =>
        {
            e.ToTable("forms");
            e.Property(x => x.Title).HasMaxLength(300);
            e.Property(x => x.SchemaJson).HasColumnType("jsonb");
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(20);
            e.Property(x => x.AiModel).HasMaxLength(100);
            // If a document is deleted, keep its forms but drop the link.
            e.HasOne(x => x.Document).WithMany(d => d.Forms)
                .HasForeignKey(x => x.DocumentId).OnDelete(DeleteBehavior.SetNull);
            e.HasIndex(x => x.DocumentId);
            e.HasIndex(x => x.UpdatedAt);
            e.Property(x => x.OwnerId).HasMaxLength(64);
            e.Property(x => x.OwnerEmail).HasMaxLength(320);
            e.Property(x => x.FillAccess).HasConversion<string>().HasMaxLength(20);
            e.HasIndex(x => x.OwnerId);
        });

        b.Entity<FormShare>(e =>
        {
            e.ToTable("form_shares");
            e.HasKey(x => new { x.FormId, x.Email });
            e.Property(x => x.Email).HasMaxLength(320);
            e.Property(x => x.Role).HasConversion<string>().HasMaxLength(20);
            e.HasOne(x => x.Form).WithMany(f => f.Shares).HasForeignKey(x => x.FormId).OnDelete(DeleteBehavior.Cascade);
            e.HasIndex(x => x.Email);
        });

        b.Entity<AuditEvent>(e =>
        {
            e.ToTable("audit_events");
            e.Property(x => x.Actor).HasMaxLength(320);
            e.Property(x => x.Action).HasMaxLength(60);
            e.Property(x => x.Detail).HasMaxLength(500);
            e.HasIndex(x => x.FormId);
            e.HasIndex(x => x.DocumentId);
            e.HasIndex(x => x.At);
        });

        b.Entity<FormSubmission>(e =>
        {
            e.ToTable("form_submissions");
            e.Property(x => x.DataJson).HasColumnType("jsonb");
            e.HasOne(x => x.Form).WithMany(f => f.Submissions)
                .HasForeignKey(x => x.FormId).OnDelete(DeleteBehavior.Cascade);
            e.HasIndex(x => x.FormId);
            e.Property(x => x.SubmittedBy).HasMaxLength(320);
        });
    }
}
