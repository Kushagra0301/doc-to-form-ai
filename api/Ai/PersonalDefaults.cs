using DocToForm.Api.Domain;

namespace DocToForm.Api.Ai;

// A default answer is shown to everyone who opens the published form, so it may only hold
// a fixed fact of the document (protocol number, sponsor, title). The prompt says so, but on
// a copy someone already filled in the model still copies their answers. This removes what
// can only be one person's answer: dates, contact details, choices, signatures, and every
// default in a sign-off section (one with a signature field). Runs after the AI step only;
// defaults the owner sets in the editor are kept.
public static class PersonalDefaults
{
    private static readonly HashSet<FieldType> FactTypes =
        [FieldType.Text, FieldType.Textarea, FieldType.RichText, FieldType.Number];

    public static FormDefinition Clear(FormDefinition form)
    {
        foreach (var section in form.Sections) Clear(section);
        return form;
    }

    public static FormSection Clear(FormSection section)
    {
        var signOff = section.Fields.Any(f => f.Type == FieldType.Signature);
        foreach (var field in section.Fields)
            if (signOff || !FactTypes.Contains(field.Type)) field.DefaultValue = null;
        return section;
    }
}
