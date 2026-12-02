// Generated from contracts/out/DealEscrow.json and HandleRegistry.json by scripts/gen-selectors.mjs. Do not edit by hand.
export const FN = {
  "setupFee": "0x243b5710",
  "platformBps": "0xf76835e6",
  "dealCount": "0xeadb3c9c",
  "campaignCount": "0x7274e30d",
  "getDeal": "0x82fd5bac",
  "createDeal": "0x4f8ee94e",
  "claimSlot": "0x862c3079",
  "applyToCampaign": "0x2036d14c",
  "approveApplication": "0x13efe858",
  "declineApplication": "0xfcee6068",
  "applications": "0x66852374",
  "revokeClaim": "0xc21d89dd",
  "reopenLapsed": "0xe3c2bf8f",
  "submitPost": "0x930b2bbb",
  "claimTranche": "0x54d9e50a",
  "refundOnFail": "0x9eb4f361",
  "refundTimeout": "0xda29af33",
  "trancheAmount": "0x3e9748f8"
} as const
export const EV = {
  "ApplicationDecided": "0x29ba4dc971b444e97a086521607b5a59546c7b0f7fb6ff56ebb1cf3128108f5d",
  "Applied": "0x440cc9d1437138546e6528f50308829af63f31c5528efb13eea6382baf583589",
  "ConfigChanged": "0xb9b6902016bd1219d5fa6161243b61e7e9f7f959526dd94ef8fa3e403bf881c3",
  "DealCreated": "0x0b0da5b2159723eed649bea22876eb44aaef9baf5f21c548bc23981f9d3aaa09",
  "EIP712DomainChanged": "0x0a6387c9ea3628b88a633bb4f3b151770f70085117a15f9bf3787cda53f13d31",
  "OwnershipTransferred": "0x8be0079c531659141344cd1fd0a4f28419497f9722a3daafe3b4186f6b6457e0",
  "Paused": "0x62e78cea01bee320cd4e420270b5ea74000d11b0c9f74754ebdbfc544b05a258",
  "PostAccepted": "0x1d1bf8d8d944c20c554a12c24beeeb1b88677dfaa7a5e39eac6cc2d9ce4207fa",
  "ReceiptWritten": "0x9f1f7a67723c2f0b8c948b2c8c6be4108feb12a94fce3915e220c07e9d4bd0c7",
  "Refunded": "0x287f88c8d5bc1655d16bcc4bea7a21c8b723d315fe856a6e771c0caf0b1845be",
  "SlotClaimed": "0x23ad4bc50e60cf216d89ca02e3daafb10c1ef3dcfe1cb2a4dc4d095e5b04fd14",
  "SlotReopened": "0x579ed5fb0c3fc4568835f4c943b486f7305ce8c7322af85e11f248d616109a2d",
  "TranchePaid": "0xb901f193e1dba0566ffa4e82312c86df0d678a21307478136841dbc668ecd68f",
  "Unpaused": "0x5db9ee0a495bf2e6ff9c91a7834c1ba4fdd244a5e8aa4e537bd38aeae4b073aa"
} as const
export const ERR = {
  "BadHandle": "0xc9491d4a",
  "BadSignature": "0x5cd5d233",
  "BadTerms": "0x8dc59921",
  "NotLinked": "0x5b2a47ae",
  "SlotTaken": "0xc0a105b1",
  "StringTooLong": "0x305a27a9",
  "TooEarly": "0x085de625",
  "TooLate": "0xecdd1c29",
  "AlreadyApplied": "0x00a81806",
  "BadStatus": "0x5c975bda",
  "EnforcedPause": "0xd93c0665",
  "FeeTooLow": "0xf04f3db2",
  "LowGas": "0x4a48966d",
  "NotFunder": "0xa598aebe",
  "NotKol": "0xa622e324",
  "ReentrancyGuardReentrantCall": "0x3ee5aeb5"
} as const
export const HANDLE_FN = {
  "linked": "0x5d758383",
  "handleChallenge": "0x55ec2270",
  "ownerOfHandle": "0x1da94fb4",
  "hashHandle": "0xf74922cc",
  "linkHandle": "0x67c3ea80",
  "unlinkHandle": "0x2ab85ca4"
} as const
export const HANDLE_EV = {
  "EIP712DomainChanged": "0x0a6387c9ea3628b88a633bb4f3b151770f70085117a15f9bf3787cda53f13d31",
  "HandleLinked": "0x2f855ef511e45b81cb736d9e25b6214a63db981900346650f6c6bde74240f7f2",
  "OwnershipTransferred": "0x8be0079c531659141344cd1fd0a4f28419497f9722a3daafe3b4186f6b6457e0",
  "VerifierChanged": "0x00accbf0787bf565863b49aef6d6d8ff2f631f1da95c76e016aed7a21a11a7b7"
} as const
