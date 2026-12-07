using DocToForm.Api.Domain;
using Microsoft.EntityFrameworkCore;

namespace DocToForm.Api.Data;

public sealed class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options)
{
    public DbSet<DocumentEntity> Documents => Set<DocumentEntity>();
    public DbSet<FormEntity> Forms => Set<FormEntity>();
    public DbSet<FormSubmission> Submissions => Set<FormSubmission>();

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
        });

        b.Entity<FormSubmission>(e =>
        {
            e.ToTable("form_submissions");
            e.Property(x => x.DataJson).HasColumnType("jsonb");
            e.HasOne(x => x.Form).WithMany(f => f.Submissions)
                .HasForeignKey(x => x.FormId).OnDelete(DeleteBehavior.Cascade);
            e.HasIndex(x => x.FormId);
        });
    }
}
