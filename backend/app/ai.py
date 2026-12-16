import httpx
from .config import settings

DEPARTMENTS=["Tamil Nadu Public Works Department","Tamil Nadu Health and Family Welfare Department","Tamil Nadu School Education Department","Tamil Nadu Municipal Administration and Water Supply Department","Tamil Nadu Transport Department","Tamil Nadu Electricity Board"]

def recommend(text:str):
    t=text.lower()
    keywords={"water":DEPARTMENTS[3],"road":DEPARTMENTS[0],"bridge":DEPARTMENTS[0],"hospital":DEPARTMENTS[1],"school":DEPARTMENTS[2],"teacher":DEPARTMENTS[2],"bus":DEPARTMENTS[4],"electricity":DEPARTMENTS[5],"power":DEPARTMENTS[5]}
    matches=[(k,v) for k,v in keywords.items() if k in t]
    dept=matches[0][1] if matches else DEPARTMENTS[3]
    reason=f"The description mentions {matches[0][0]}, which is commonly associated with this department." if matches else "This is a preliminary suggestion based on the subject. Confirm the jurisdiction before filing."
    return {"department":dept,"confidence":0.78 if matches else 0.42,"reason":reason,"alternatives":DEPARTMENTS[:3] if not matches else [d for d in DEPARTMENTS if d!=dept][:2],"notice":"AI suggestions are advisory. Verify the responsible authority and PIO before official filing."}

async def draft(service_type:str,description:str,language:str="English"):
    if settings.llm_api_key:
        prompt=(f"Create a clear, factual {service_type} draft in {language}. Do not invent facts, laws, officers, addresses or dates. Preserve only details supplied. Separate missing details as questions. Citizen text: {description}")
        async with httpx.AsyncClient(timeout=45) as c:
            r=await c.post("https://api.openai.com/v1/chat/completions",headers={"Authorization":f"Bearer {settings.llm_api_key}"},json={"model":settings.llm_model,"messages":[{"role":"user","content":prompt}],"temperature":0.3})
            r.raise_for_status()
            return r.json()["choices"][0]["message"]["content"]
    if service_type=="RTI":
        return f"""To,
The Public Information Officer,
[Relevant Public Authority]

Subject: Request for information under the Right to Information Act, 2005

Respected Sir/Madam,

I request the following existing information/records concerning:

{description}

Kindly provide the information in the requested form, where available. If any part of this request is held by another public authority, please consider the applicable transfer procedure.

Applicant name: [Your name]
Address: [Your postal address]
Date: [Date]

Yours faithfully,
[Your name]

Review all details and verify the correct public authority before filing."""
    return f"""To,
The Grievance Redressal Officer,
[Relevant Department]

Subject: Complaint regarding [brief issue]

Respected Sir/Madam,

I wish to bring to your attention the following issue:

{description}

I request that the department examine this matter, take appropriate corrective action and provide an update on the action taken.

Location: [Enter location]
Date: [Date]
Complainant: [Your name]
Contact: [Your contact details]

Please review and complete the placeholders before submission."""
