// Autofill field configuration imported from previous dataset export.
globalThis.AUTOFILL_DATA = {
  "version": 5,
  "exportedAt": "2025-09-30T21:06:53Z",
  "data": {
    "fields": [
      {
        "name": "First Name",
        "labels": [
          "First Name",
          "Preferred First Name",
          "Given Name",
          "Forename",
          "Legal Given Name"
        ],
        "matchers": [
          "input[name='job_application[first_name]']",
          "#first_name",
          "input[name='firstName']",
          "#nameFirst",
          "input[name='firstname']",
          "#first-name",
          "input[name='applicant.firstName']",
          "input[name='candidate[first_name]']",
          "input[id='first-name-input']",
          "input[autocomplete='given-name']",
          "input[aria-label*='first name' i]",
          "input[placeholder*='first' i]",
          "input[name*='first' i]",
          "input[id*='first' i]"
        ]
      },
      {
        "name": "Last Name",
        "labels": [
          "Last Name",
          "Preferred Last Name",
          "Surname",
          "Family Name",
          "Legal Surname"
        ],
        "matchers": [
          "input[name='job_application[last_name]']",
          "#last_name",
          "input[name='lastName']",
          "#nameLast",
          "input[name='lastname']",
          "#last-name",
          "input[name='applicant.lastName']",
          "input[name='candidate[last_name]']",
          "input[autocomplete='family-name']",
          "input[aria-label*='last name' i]",
          "input[placeholder*='last' i]",
          "input[placeholder*='surname' i]",
          "input[name*='last' i]",
          "input[name*='surname' i]",
          "input[id*='last' i]",
          "input[id*='surname' i]"
        ]
      },
      {
        "name": "Full Name",
        "labels": [
          "Name",
          "Full Name",
          "First and Last Name",
          "FullName",
          "Legal Name",
          "Complete Name"
        ],
        "matchers": [
          "input[name='full_name']",
          "input[name='FullName']",
          "input[name='fullname']",
          "input[name='_systemfield_name']",
          "input[id='_systemfield_name']",
          "#_systemfield_name",
          "input[name='candidate[name]']",
          "input[aria-label*='full name' i]",
          "input[placeholder*='full name' i]",
          "input[id*='full' i][id*='name' i]",
          "input[name*='full' i][name*='name' i]"
        ]
      },
      {
        "name": "Email",
        "labels": [
          "Email",
          "E-mail",
          "Confirm Email",
          "Confirm your Email",
          "Email Address",
          "email address",
          "Work Email",
          "Contact Email"
        ],
        "matchers": [
          "input[type='email']",
          "input[name='job_application[email]']",
          "input[name='email']",
          "input[name='_systemfield_email']",
          "input[id='_systemfield_email']",
          "#_systemfield_email",
          "#primaryEmail",
          "input#email",
          "#email",
          "input[name='candidate[email]']",
          "input[name='emailAddress']",
          "input[name='applicant.email']",
          "input[type='email']",
          "input[aria-label*='email' i]",
          "input[placeholder*='email' i]",
          "input[name*='email' i]",
          "input[id*='email' i]"
        ]
      },
      {
        "name": "Phone",
        "labels": [
          "Phone",
          "Phone Number",
          "Mobile",
          "Mobile Number",
          "Telephone",
          "Tel",
          "Contact Number"
        ],
        "matchers": [
          "input[name='job_application[phone]']",
          "#phone",
          "input[name='phoneNumber']",
          "#phoneNumber",
          "input[name='phone']",
          "input[name='candidate[phone]']",
          "input[autocomplete='tel']",
          "input[type='tel']",
          "input[aria-label*='phone' i]",
          "input[aria-label*='mobile' i]",
          "input[placeholder*='phone' i]",
          "input[placeholder*='mobile' i]",
          "input[name*='phone' i]",
          "input[name*='mobile' i]",
          "input[id*='phone' i]",
          "input[id*='mobile' i]"
        ]
      },
      {
        "name": "Country",
        "labels": [
          "Country",
          "Country/Region",
          "Nation"
        ],
        "matchers": [
          "select[autocomplete='country-name']",
          "select[name*='country' i]",
          "select[id*='country' i]",
          "input[autocomplete='country-name']",
          "input[name='Country']",
          "input[name='country']",
          "input[aria-label*='country' i]",
          "select[aria-label*='country' i]"
        ]
      },
      {
        "name": "Address 1",
        "labels": [
          "Address Line 1",
          "Street Address",
          "Address",
          "Street",
          "Address 1"
        ],
        "matchers": [
          "input[autocomplete='address-line1']",
          "input[name='addressLine1']",
          "input[name*='address1' i]",
          "input[id*='address1' i]",
          "input[aria-label*='address line 1' i]",
          "input[placeholder*='address line 1' i]"
        ]
      },
      {
        "name": "City",
        "labels": [
          "City"
        ],
        "matchers": [
          "input[autocomplete='address-level2']",
          "input[name='city']",
          "input[id*='city' i]",
          "input[aria-label*='city' i]",
          "input[placeholder*='city' i]"
        ]
      },
      {
        "name": "State / Region",
        "labels": [
          "State",
          "Province",
          "Region",
          "County",
          "State/Province",
          "State/Region"
        ],
        "matchers": [
          "input[autocomplete='address-level1']",
          "select[autocomplete='address-level1']",
          "input[name*='state' i]",
          "select[name*='state' i]",
          "input[name*='province' i]",
          "select[name*='province' i]",
          "input[id*='state' i]",
          "select[id*='state' i]",
          "input[id*='province' i]",
          "select[id*='province' i]"
        ]
      },
      {
        "name": "Post Code",
        "labels": [
          "Postal Code",
          "ZIP",
          "ZIP Code",
          "Postcode",
          "Post Code"
        ],
        "matchers": [
          "input[autocomplete='postal-code']",
          "input[name='postalCode']",
          "input[name*='zip' i]",
          "input[name*='postcode' i]",
          "input[name*='postal' i]",
          "input[id*='zip' i]",
          "input[id*='post' i]",
          "input[aria-label*='zip' i]",
          "input[aria-label*='postal' i]"
        ]
      },
      {
        "name": "Current Location",
        "labels": [
          "Current Location",
          "Location",
          "City of Residence",
          "Where are you based?",
          "Preferred Location"
        ],
        "matchers": [
          "input[name='location']",
          "input[name='Location']",
          "input[aria-label*='current location' i]",
          "input[placeholder*='current location' i]",
          "input[id*='location' i]",
          "input[name*='city' i]"
        ]
      },
      {
        "name": "Current Company",
        "labels": [
          "Current Company",
          "Employer",
          "Company",
          "Most Recent Employer",
          "Present Employer"
        ],
        "matchers": [
          "input[name='org']",
          "input[name='Candidate.CurrentCompany']",
          "input[name*='current_company' i]",
          "input[id*='current_company' i]",
          "input[aria-label*='current company' i]",
          "input[placeholder*='current company' i]"
        ]
      },
      {
        "name": "Current Title",
        "labels": [
          "Current Title",
          "Job Title",
          "Role",
          "Position",
          "Current Position"
        ],
        "matchers": [
          "input[name='Candidate.CurrentTitle']",
          "input[name*='current_title' i]",
          "input[id*='current_title' i]",
          "input[aria-label*='current title' i]",
          "input[placeholder*='current title' i]",
          "input[name*='job title' i]",
          "input[placeholder*='job title' i]"
        ]
      },
      {
        "name": "LinkedIn URL",
        "labels": [
          "LinkedIn",
          "LinkedIn Profile",
          "LinkedIn URL",
          "Profile (LinkedIn)"
        ],
        "matchers": [
          "input[name='urls[LinkedIn]']",
          "input[name*='linkedin' i]",
          "input[id*='linkedin' i]",
          "input[aria-label*='linkedin' i]",
          "input[placeholder*='linkedin' i]"
        ]
      },
      {
        "name": "GitHub URL",
        "labels": [
          "GitHub",
          "GitHub Profile",
          "GitHub URL",
          "Repository Link"
        ],
        "matchers": [
          "input[name='urls[GitHub]']",
          "input[name*='github' i]",
          "input[id*='github' i]",
          "input[aria-label*='github' i]",
          "input[placeholder*='github' i]"
        ]
      },
      {
        "name": "Portfolio / Website",
        "labels": [
          "Portfolio",
          "Website",
          "Personal Website",
          "Site",
          "URL",
          "Sitio web",
          "Site web",
          "Webseite"
        ],
        "matchers": [
          "input[name='urls[Portfolio]']",
          "input[name*='portfolio' i]",
          "input[id*='portfolio' i]",
          "input[name*='website' i]",
          "input[id*='website' i]",
          "input[aria-label*='portfolio' i]",
          "input[placeholder*='portfolio' i]",
          "input[aria-label*='website' i]",
          "input[placeholder*='website' i]"
        ]
      },
      {
        "name": "Password",
        "labels": [
          "Password",
          "Verify Password",
          "Verify New Password"
        ],
        "matchers": [
          "input[type='password']"
        ]
      }
    ]
  }
};
