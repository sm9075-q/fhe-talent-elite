pragma solidity ^0.8.24;

import { FHE, euint32, externalEuint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract TalentIdentityElite is ZamaEthereumConfig {
    
    struct TalentProfile {
        string encryptedIdentity;      
        euint32 encryptedContribution; 
        uint256 publicSkillLevel;      
        uint256 publicReputation;      
        string description;            
        address creator;               
        uint256 timestamp;             
        uint32 decryptedContribution;  
        bool isVerified;               
    }
    
    mapping(string => TalentProfile) public talentProfiles;
    
    string[] public profileIds;
    
    event TalentProfileCreated(string indexed profileId, address indexed creator);
    event DecryptionVerified(string indexed profileId, uint32 decryptedContribution);
    
    constructor() ZamaEthereumConfig() {
    }
    
    function createTalentProfile(
        string calldata profileId,
        string calldata encryptedIdentity,
        externalEuint32 encryptedContribution,
        bytes calldata inputProof,
        uint256 publicSkillLevel,
        uint256 publicReputation,
        string calldata description
    ) external {
        require(bytes(talentProfiles[profileId].encryptedIdentity).length == 0, "Profile already exists");
        
        require(FHE.isInitialized(FHE.fromExternal(encryptedContribution, inputProof)), "Invalid encrypted input");
        
        talentProfiles[profileId] = TalentProfile({
            encryptedIdentity: encryptedIdentity,
            encryptedContribution: FHE.fromExternal(encryptedContribution, inputProof),
            publicSkillLevel: publicSkillLevel,
            publicReputation: publicReputation,
            description: description,
            creator: msg.sender,
            timestamp: block.timestamp,
            decryptedContribution: 0,
            isVerified: false
        });
        
        FHE.allowThis(talentProfiles[profileId].encryptedContribution);
        
        FHE.makePubliclyDecryptable(talentProfiles[profileId].encryptedContribution);
        
        profileIds.push(profileId);
        
        emit TalentProfileCreated(profileId, msg.sender);
    }
    
    function verifyDecryption(
        string calldata profileId, 
        bytes memory abiEncodedClearValue,
        bytes memory decryptionProof
    ) external {
        require(bytes(talentProfiles[profileId].encryptedIdentity).length > 0, "Profile does not exist");
        require(!talentProfiles[profileId].isVerified, "Data already verified");
        
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(talentProfiles[profileId].encryptedContribution);
        
        FHE.checkSignatures(cts, abiEncodedClearValue, decryptionProof);
        
        uint32 decodedValue = abi.decode(abiEncodedClearValue, (uint32));
        
        talentProfiles[profileId].decryptedContribution = decodedValue;
        talentProfiles[profileId].isVerified = true;
        
        emit DecryptionVerified(profileId, decodedValue);
    }
    
    function getEncryptedContribution(string calldata profileId) external view returns (euint32) {
        require(bytes(talentProfiles[profileId].encryptedIdentity).length > 0, "Profile does not exist");
        return talentProfiles[profileId].encryptedContribution;
    }
    
    function getTalentProfile(string calldata profileId) external view returns (
        string memory encryptedIdentity,
        uint256 publicSkillLevel,
        uint256 publicReputation,
        string memory description,
        address creator,
        uint256 timestamp,
        bool isVerified,
        uint32 decryptedContribution
    ) {
        require(bytes(talentProfiles[profileId].encryptedIdentity).length > 0, "Profile does not exist");
        TalentProfile storage profile = talentProfiles[profileId];
        
        return (
            profile.encryptedIdentity,
            profile.publicSkillLevel,
            profile.publicReputation,
            profile.description,
            profile.creator,
            profile.timestamp,
            profile.isVerified,
            profile.decryptedContribution
        );
    }
    
    function getAllProfileIds() external view returns (string[] memory) {
        return profileIds;
    }
    
    function isAvailable() public pure returns (bool) {
        return true;
    }
}