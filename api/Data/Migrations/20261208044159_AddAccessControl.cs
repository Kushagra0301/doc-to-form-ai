using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace DocToForm.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddAccessControl : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "FillAccess",
                table: "forms",
                type: "character varying(20)",
                maxLength: 20,
                nullable: false,
                defaultValue: "Anyone");

            migrationBuilder.AddColumn<string>(
                name: "OwnerEmail",
                table: "forms",
                type: "character varying(320)",
                maxLength: 320,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "OwnerId",
                table: "forms",
                type: "character varying(64)",
                maxLength: 64,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "SubmittedBy",
                table: "form_submissions",
                type: "character varying(320)",
                maxLength: 320,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "OwnerEmail",
                table: "documents",
                type: "character varying(320)",
                maxLength: 320,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "OwnerId",
                table: "documents",
                type: "character varying(64)",
                maxLength: 64,
                nullable: true);

            migrationBuilder.CreateTable(
                name: "audit_events",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    At = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    Actor = table.Column<string>(type: "character varying(320)", maxLength: 320, nullable: false),
                    Action = table.Column<string>(type: "character varying(60)", maxLength: 60, nullable: false),
                    DocumentId = table.Column<Guid>(type: "uuid", nullable: true),
                    FormId = table.Column<Guid>(type: "uuid", nullable: true),
                    Detail = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_audit_events", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "form_shares",
                columns: table => new
                {
                    FormId = table.Column<Guid>(type: "uuid", nullable: false),
                    Email = table.Column<string>(type: "character varying(320)", maxLength: 320, nullable: false),
                    Role = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_form_shares", x => new { x.FormId, x.Email });
                    table.ForeignKey(
                        name: "FK_form_shares_forms_FormId",
                        column: x => x.FormId,
                        principalTable: "forms",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_forms_OwnerId",
                table: "forms",
                column: "OwnerId");

            migrationBuilder.CreateIndex(
                name: "IX_documents_OwnerId",
                table: "documents",
                column: "OwnerId");

            migrationBuilder.CreateIndex(
                name: "IX_audit_events_At",
                table: "audit_events",
                column: "At");

            migrationBuilder.CreateIndex(
                name: "IX_audit_events_DocumentId",
                table: "audit_events",
                column: "DocumentId");

            migrationBuilder.CreateIndex(
                name: "IX_audit_events_FormId",
                table: "audit_events",
                column: "FormId");

            migrationBuilder.CreateIndex(
                name: "IX_form_shares_Email",
                table: "form_shares",
                column: "Email");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "audit_events");

            migrationBuilder.DropTable(
                name: "form_shares");

            migrationBuilder.DropIndex(
                name: "IX_forms_OwnerId",
                table: "forms");

            migrationBuilder.DropIndex(
                name: "IX_documents_OwnerId",
                table: "documents");

            migrationBuilder.DropColumn(
                name: "FillAccess",
                table: "forms");

            migrationBuilder.DropColumn(
                name: "OwnerEmail",
                table: "forms");

            migrationBuilder.DropColumn(
                name: "OwnerId",
                table: "forms");

            migrationBuilder.DropColumn(
                name: "SubmittedBy",
                table: "form_submissions");

            migrationBuilder.DropColumn(
                name: "OwnerEmail",
                table: "documents");

            migrationBuilder.DropColumn(
                name: "OwnerId",
                table: "documents");
        }
    }
}
